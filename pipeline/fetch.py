"""Ham veriyi indirir. Kaynak düşerse son iyi kopyayı kullanır ve bunu işaretler."""
import csv
import io
import json
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
STATE = ROOT / "state"
UA = "Mozilla/5.0 (compatible; piyasa-barometresi/1.0)"


def http(url, timeout=45, tries=3):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception:
            if attempt == tries - 1:
                raise
            time.sleep(2 * (attempt + 1))


def _series(pairs):
    s = pd.Series({pd.Timestamp(d): float(v) for d, v in pairs}, dtype=float)
    return s.sort_index()


def _utc_day(seconds):
    return datetime.fromtimestamp(int(seconds), timezone.utc).date()


def fred(sid):
    text = http(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}").decode()
    rows = list(csv.reader(io.StringIO(text)))
    if not rows or len(rows[0]) != 2 or rows[0][1] != sid:
        raise ValueError(f"FRED {sid}: beklenmeyen yanıt")
    return _series([(d, v) for d, v in rows[1:] if v not in ("", ".")])


def cboe(sym):
    text = http(f"https://cdn.cboe.com/api/global/us_indices/daily_prices/{sym}_History.csv").decode()
    rows = [r for r in csv.reader(io.StringIO(text)) if r]
    if rows[0][0] != "DATE":
        raise ValueError(f"Cboe {sym}: beklenmeyen yanıt")
    return _series([(datetime.strptime(r[0], "%m/%d/%Y"), r[-1]) for r in rows[1:]])


def coinmetrics(metric):
    url = ("https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc"
           f"&metrics={metric}&frequency=1d&page_size=10000")
    return _series([(r["time"][:10], r[metric]) for r in json.loads(http(url))["data"] if r.get(metric)])


def btc_spot():
    return float(json.loads(http("https://api.exchange.coinbase.com/products/BTC-USD/ticker"))["price"])


def fear_greed():
    rows = json.loads(http("https://api.alternative.me/fng/?limit=0"))["data"]
    return _series([(_utc_day(r["timestamp"]), r["value"]) for r in rows])


def stablecoins():
    rows = json.loads(http("https://stablecoins.llama.fi/stablecoincharts/all", timeout=90))
    return _series([(_utc_day(r["date"]), r["totalCirculatingUSD"]["peggedUSD"]) for r in rows])


def dvol():
    out, end = [], int(time.time() * 1000)
    start = int(datetime(2021, 3, 1, tzinfo=timezone.utc).timestamp() * 1000)
    while end and end > start:
        url = ("https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC"
               f"&start_timestamp={start}&end_timestamp={end}&resolution=1D")
        res = json.loads(http(url, timeout=60))["result"]
        out += res["data"]
        nxt = res.get("continuation")
        end = nxt if nxt and nxt < end else None
    return _series([(_utc_day(r[0] / 1000), r[4]) for r in out])


def funding():
    """Günlük ortalama saatlik fonlama. Geçmiş state/ altında birikir, yalnızca eksik günler istenir."""
    path = STATE / "funding_btc.csv"
    old = pd.Series(dtype=float)
    if path.exists():
        old = pd.read_csv(path, index_col=0, parse_dates=True).iloc[:, 0]
    now = datetime.now(timezone.utc)
    cur = (old.index[-1].to_pydatetime().replace(tzinfo=timezone.utc) if len(old)
           else datetime(2019, 5, 1, tzinfo=timezone.utc))
    hours = {}
    while cur < now:
        end = min(cur + timedelta(days=30), now)
        url = ("https://www.deribit.com/api/v2/public/get_funding_rate_history?instrument_name=BTC-PERPETUAL"
               f"&start_timestamp={int(cur.timestamp() * 1000)}&end_timestamp={int(end.timestamp() * 1000)}")
        for r in json.loads(http(url, timeout=60))["result"]:
            hours[pd.Timestamp(r["timestamp"], unit="ms")] = float(r["interest_1h"])
        cur = end
    s = pd.Series(hours, dtype=float).sort_index()
    # Kayıt, kapsadığı saatin sonunda damgalanır; 00:00 damgası önceki güne aittir.
    s.index = (s.index - pd.Timedelta(seconds=1)).normalize()
    counts, means = s.groupby(level=0).size(), s.groupby(level=0).mean()
    today = pd.Timestamp(now.date())
    full = means[(counts >= 20) & (means.index < today)]
    merged = pd.concat([old, full])
    merged = merged[~merged.index.duplicated(keep="last")].sort_index()
    STATE.mkdir(exist_ok=True)
    merged.rename("interest_1h").rename_axis("date").to_csv(path, float_format="%.10f", lineterminator="\n")
    return merged


def cot():
    url = ("https://publicreporting.cftc.gov/resource/gpe5-46if.json?cftc_contract_market_code=13874A&$limit=5000"
           "&$select=report_date_as_yyyy_mm_dd,open_interest_all,asset_mgr_positions_long,asset_mgr_positions_short")
    return _series([(r["report_date_as_yyyy_mm_dd"][:10],
                     (float(r["asset_mgr_positions_long"]) - float(r["asset_mgr_positions_short"]))
                     / float(r["open_interest_all"]) * 100)
                    for r in json.loads(http(url, timeout=60)) if float(r.get("open_interest_all", 0)) > 0])


FETCHERS = {
    **{s: (lambda s=s: fred(s)) for s in ["WALCL", "WTREGEN", "RRPONTSYD", "NFCI", "DFII10", "DTWEXBGS",
                                          "ICSA", "BAA10Y", "NCBEILQ027S", "GDP"]},
    "VIX": lambda: cboe("VIX"), "VIX3M": lambda: cboe("VIX3M"), "SPX": lambda: cboe("SPX"),
    "BTC": lambda: coinmetrics("PriceUSD"), "MVRV": lambda: coinmetrics("CapMVRVCur"),
    "FNG": fear_greed, "STABLE": stablecoins, "DVOL": dvol, "FUNDING": funding, "COT": cot,
}


def load_all(log=print):
    """(seriler, kaynak durumu) döndürür. Durum: ok | onbellek | yok."""
    CACHE.mkdir(exist_ok=True)
    raw, status = {}, {}
    for name, fn in FETCHERS.items():
        path = CACHE / f"{name}.csv"
        try:
            s = fn().dropna()
            if s.empty:
                raise ValueError("boş seri")
            s.rename("v").rename_axis("d").to_csv(path)
            status[name] = "ok"
        except Exception as e:
            log(f"UYARI {name}: {type(e).__name__}: {e}")
            if not path.exists():
                status[name] = "yok"
                continue
            s = pd.read_csv(path, index_col=0, parse_dates=True).iloc[:, 0]
            status[name] = "onbellek"
        raw[name] = s
        log(f"{name:12} {status[name]:9} {len(s):6} satır, son {s.index[-1].date()} = {s.iloc[-1]:.6g}")
    try:
        spot = btc_spot()
        if "BTC" in raw:
            raw["BTC"].loc[pd.Timestamp(datetime.now(timezone.utc).date())] = spot
        status["BTCSPOT"] = "ok"
    except Exception as e:
        log(f"UYARI BTC spot: {type(e).__name__}: {e}")
        status["BTCSPOT"] = "yok"
    return raw, status
