"""Ham seriden göstergeye, göstergeden skora, skordan geçmiş teste."""
import numpy as np
import pandas as pd

from .config import BANDS, INDICATORS, PILLARS, PILLAR_WEIGHT

MIN_OBS = 365  # yüzdelik dilim için en az bir yıllık veri

# Veri, gözlem tarihinden kaç gün sonra herkese açık oluyor? Geçmiş test geleceği görmesin diye.
LAG = {"WALCL": 1, "WTREGEN": 1, "RRPONTSYD": 0, "NFCI": 5, "DFII10": 1, "DTWEXBGS": 5, "ICSA": 5, "BAA10Y": 1,
       "VIX": 0, "VIX3M": 0, "SPX": 0, "BTC": 0, "MVRV": 1, "FNG": 0, "STABLE": 1, "DVOL": 0, "FUNDING": 1, "COT": 4}
QUARTER_LAG = 165


def publish(s, lag, today):
    """Seriyi yayımlandığı güne taşır, henüz yayımlanmamış sayılanı atar.

    Bugün ve geçmiş aynı kuralla hesaplanır; böylece dünkü skor sonradan değişmez.
    """
    out = pd.Series(s.values, index=s.index + pd.Timedelta(days=lag))
    return out[out.index <= today]


def daily(s, days):
    return s.reindex(s.index.union(days)).ffill().reindex(days)


def build_values(raw, today):
    """Her gösterge için yayım gecikmesi uygulanmış günlük değerler ve son gözlem tarihleri."""
    days = pd.date_range("1996-01-01", today, freq="D")
    v, asof = {}, {}

    def used(name):
        i = raw[name].index
        return i[i + pd.Timedelta(days=LAG.get(name, 0)) <= today][-1]

    def g(name):
        return daily(publish(raw[name], LAG[name], today), days)

    def put(key, fn, *needs):
        if all(n in raw for n in needs):
            v[key] = fn()
            asof[key] = min(used(n) for n in needs)

    def change(s, n):
        return s.pct_change(n, fill_method=None) * 100

    put("netlik", lambda: change(g("WALCL") / 1000 - g("WTREGEN") / 1000 - g("RRPONTSYD").fillna(0), 91),
        "WALCL", "WTREGEN", "RRPONTSYD")
    put("nfci", lambda: g("NFCI"), "NFCI")
    put("reelfaiz", lambda: g("DFII10").diff(91), "DFII10")
    put("dolar", lambda: change(g("DTWEXBGS"), 91), "DTWEXBGS")
    put("issizlik", lambda: daily(publish(
        (raw["ICSA"].rolling(4).mean() / raw["ICSA"].rolling(52).mean() - 1) * 100, LAG["ICSA"], today), days), "ICSA")
    put("stablecoin", lambda: change(g("STABLE"), 30), "STABLE")

    put("vix", lambda: g("VIX"), "VIX")
    put("vixvade", lambda: daily((raw["VIX"] / raw["VIX3M"]).dropna(), days), "VIX", "VIX3M")
    put("kredi", lambda: g("BAA10Y"), "BAA10Y")
    put("dvol", lambda: g("DVOL"), "DVOL")

    if "BTC" in raw:
        b = raw["BTC"].asfreq("D").ffill()
        put("btcvol", lambda: daily(np.log(b).diff().rolling(30).std() * np.sqrt(365) * 100, days), "BTC")
        put("btctrend", lambda: daily((b / b.rolling(200).mean() - 1) * 100, days), "BTC")
        put("btcmom", lambda: daily(change(b, 90), days), "BTC")
    put("mvrv", lambda: g("MVRV"), "MVRV")

    if "SPX" in raw:
        p = raw["SPX"]
        put("sptrend", lambda: daily((p / p.rolling(200).mean() - 1) * 100, days), "SPX")
        put("spmom", lambda: daily(change(p, 126), days), "SPX")
        put("vrp", lambda: daily((raw["VIX"] - np.log(p).diff().rolling(20).std() * np.sqrt(252) * 100).dropna(), days),
            "VIX", "SPX")

        def buffett():
            ratio = (raw["NCBEILQ027S"] / 1000 / raw["GDP"]).dropna() * 100
            qend = ratio.index + pd.offsets.QuarterEnd(0)
            at_qend = p.reindex(p.index.union(qend)).ffill().reindex(qend).values
            per_point = pd.Series(ratio.values / at_qend, index=ratio.index).dropna()
            return daily(publish(per_point, QUARTER_LAG, today), days) * daily(p, days)
        put("buffett", buffett, "SPX", "NCBEILQ027S", "GDP")
        if "buffett" in asof:
            asof["buffett"] = p.index[-1]

    put("cot", lambda: g("COT"), "COT")
    put("fng", lambda: g("FNG"), "FNG")
    put("funding", lambda: daily(publish(
        raw["FUNDING"].asfreq("D").rolling(7, min_periods=5).mean() * 24 * 365 * 100, LAG["FUNDING"], today), days),
        "FUNDING")
    return pd.DataFrame(v, index=days), asof


def percentile_score(s, window, direction):
    """Bugünkü değer, son `window` günün yüzde kaçından yüksek? Yüksek değer kötüyse ters çevrilir. 0-100."""
    r = s.rolling(window, min_periods=MIN_OBS)
    pct = (r.rank(method="average") - 0.5) / r.count() * 100
    return pct if direction > 0 else 100 - pct


def score_market(market, values, asof):
    """Gösterge skorları, etkin ağırlıklar, katkılar, toplam. Katkıların toplamı skora eşittir."""
    inds = [i for i in INDICATORS if market in i["markets"]]
    cols = {}
    for i in inds:
        k = i["key"]
        if k in values:
            s = percentile_score(values[k], i["window"], i["direction"])
            cols[k] = s.where(s.index <= asof[k] + pd.Timedelta(days=i["max_age"]))
    scores = pd.DataFrame(cols, index=values.index)
    weights = pd.DataFrame(0.0, index=scores.index, columns=scores.columns)
    pillars = {}
    for p in PILLARS:
        keys = [i["key"] for i in inds if i["pillar"] == p]
        have = [k for k in keys if k in scores]
        n = scores[have].notna().sum(axis=1)
        ok = n >= int(np.ceil(len(keys) / 2))
        pillars[p] = scores[have].mean(axis=1).where(ok)
        for k in have:
            weights[k] = (PILLAR_WEIGHT / n.where(ok)).where(scores[k].notna(), 0.0)
    pillars = pd.DataFrame(pillars)
    total = pillars.mean(axis=1).where(pillars.notna().all(axis=1))
    contrib = (scores.fillna(0) * weights).where(total.notna())
    return dict(scores=scores, weights=weights, contrib=contrib, pillars=pillars, total=total)


def band_of(x):
    if x is None or not np.isfinite(x):
        return None
    for b in BANDS:
        if x < b["max"]:
            return b["key"]
    return BANDS[-1]["key"]


def _spearman(a, b):
    return float(np.corrcoef(pd.Series(a).rank(), pd.Series(b).rank())[0, 1])


def ci(x):
    return [float(np.quantile(x, .05)), float(np.quantile(x, .95))] if x else None


def backtest(total, price, horizons=(30, 90), seed=7, draws=1000):
    """Skor o banttayken sonra ne oldu? Giriş bir sonraki kapanıştan varsayılır."""
    px = price[price.index >= total.first_valid_index()]
    sc = total.reindex(px.index).dropna()
    px = px.reindex(sc.index)
    cal = px.resample("D").last().ffill()
    entry_day = pd.Series(sc.index, index=sc.index).shift(-1)
    entry = px.shift(-1)
    bands = sc.map(band_of)
    out = dict(start=str(sc.index[0].date()), end=str(sc.index[-1].date()), days=int(len(sc)), horizons={})
    rng = np.random.default_rng(seed)
    for h in horizons:
        target = entry_day + pd.Timedelta(days=h)
        ok = entry_day.notna() & (target <= cal.index[-1])
        fwd = pd.Series(np.nan, index=sc.index)
        fwd[ok] = cal.reindex(target[ok]).values / entry[ok].values - 1
        low = cal[::-1].rolling(h + 1, min_periods=1).min()[::-1]
        dd = pd.Series(np.nan, index=sc.index)
        dd[ok] = low.reindex(entry_day[ok]).values / entry[ok].values - 1

        def stats(mask):
            f, d = fwd[mask & ok] * 100, dd[mask & ok] * 100
            if f.empty:
                return dict(n=0)
            return dict(n=int(len(f)), mean=float(f.mean()), median=float(f.median()),
                        up=float((f > 0).mean() * 100), p10=float(f.quantile(.1)), p90=float(f.quantile(.9)),
                        dd=float(d.mean()))
        rows = []
        for b in BANDS:
            m = bands == b["key"]
            rows.append(dict(band=b["key"], episodes=int((m & ~m.shift(fill_value=False)).sum()), **stats(m)))
        # Ardışık günler birbirine bağlıdır: güven aralığı bloklar halinde yeniden örneklemeyle.
        a, f, d = sc[ok].values, fwd[ok].values, dd[ok].values
        per_year = len(sc) / max((sc.index[-1] - sc.index[0]).days / 365, 1e-9)
        block = max(int(per_year * h / 365 * 2), 5)
        boot, boot_dd, starts = [], [], len(a) - block
        if starts > block:
            for _ in range(draws):
                idx = np.concatenate([np.arange(s, s + block)
                                      for s in rng.integers(0, starts + 1, size=len(a) // block + 1)])[:len(a)]
                boot.append(_spearman(a[idx], f[idx]))
                boot_dd.append(_spearman(a[idx], d[idx]))
        out["horizons"][str(h)] = dict(
            rows=rows, all=stats(pd.Series(True, index=sc.index)), rho=_spearman(a, f), ci=ci(boot), rho_dd=_spearman(a, d), ci_dd=ci(boot_dd),
            independent=int((sc.index[ok][-1] - sc.index[ok][0]).days // h))
    return out
