"""Tek komut: python -m pipeline.build  ->  site/data/data.json"""
import json
import math
import sys
from datetime import datetime, timezone

import pandas as pd

from . import news, score
from .config import BANDS, FEEDS, INDICATORS, MARKETS, PILLARS, PILLAR_WEIGHT, SOURCES
from .fetch import ROOT, load_all

OUT = ROOT / "site" / "data" / "data.json"
META = {i["key"]: i for i in INDICATORS}
PRICE = {"abd": "SPX", "kripto": "BTC"}


def num(x, digits=4):
    return None if x is None or not math.isfinite(x) else round(float(x), digits)


def clean(o):
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, list):
        return [clean(v) for v in o]
    return num(o) if isinstance(o, float) else o


def market_view(r, values, asof, day, prev):
    """Bir piyasanın bugünkü görünümü ve dünle farkı."""
    items = []
    for k in r["scores"].columns:
        items.append(dict(
            key=k, pillar=META[k]["pillar"], asof=str(asof[k].date()),
            value=values.at[day, k], score=r["scores"].at[day, k], weight=r["weights"].at[day, k],
            contrib=r["contrib"].at[day, k], prev_value=values.at[prev, k], prev_score=r["scores"].at[prev, k],
            prev_contrib=r["contrib"].at[prev, k]))
    return dict(score=r["total"][day], prev=r["total"][prev],
                pillars={p: dict(score=r["pillars"].at[day, p], prev=r["pillars"].at[prev, p]) for p in PILLARS},
                items=items)


def combine(views):
    """Genel görünüm: iki piyasanın eşit ağırlıklı ortalaması. Ortak göstergelerin katkıları toplanır."""
    share = 1 / len(views)
    items = {}
    for v in views:
        for it in v["items"]:
            t = items.setdefault(it["key"], {**it, "weight": 0.0, "contrib": 0.0, "prev_contrib": 0.0})
            for f in ("weight", "contrib", "prev_contrib"):
                t[f] += it[f] * share
    avg = lambda f: sum(f(v) for v in views) * share
    return dict(score=avg(lambda v: v["score"]), prev=avg(lambda v: v["prev"]),
                pillars={p: dict(score=avg(lambda v: v["pillars"][p]["score"]), prev=avg(lambda v: v["pillars"][p]["prev"]))
                         for p in PILLARS},
                items=list(items.values()))


def history(total, price=None):
    s = total.dropna()
    if price is not None:
        s = s[s.index.isin(price.index)]
    out = dict(start=str(s.index[0].date()), day=[int((d - s.index[0]).days) for d in s.index],
               score=[round(float(x), 1) for x in s])
    if price is not None:
        out["price"] = [round(float(x), 2) for x in price.reindex(s.index)]
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    raw, status = load_all()
    now = datetime.now(timezone.utc)
    today = pd.Timestamp(now.date())
    prev = today - pd.Timedelta(days=1)
    values, asof = score.build_values(raw, today)

    results = {m: score.score_market(m, values, asof) for m in MARKETS}
    views, hist, tests = {}, {}, {}
    for m, r in results.items():
        if not math.isfinite(r["total"][today]):
            sys.exit(f"HATA: {m} skoru hesaplanamadı, eski sayfa yayında kalsın.")
        price = raw[PRICE[m]]
        views[m] = market_view(r, values, asof, today, prev)
        views[m]["price"] = dict(value=float(price.iloc[-1]), prev=float(price.iloc[-2]), asof=str(price.index[-1].date()))
        hist[m] = history(r["total"], price)
        tests[m] = score.backtest(r["total"], price)
    views["genel"] = combine([views["abd"], views["kripto"]])
    hist["genel"] = history((results["abd"]["total"] + results["kripto"]["total"]) / 2)
    for v in views.values():
        v["band"], v["prev_band"] = score.band_of(v["score"]), score.band_of(v["prev"])
        gap = abs(sum(i["contrib"] for i in v["items"]) - v["score"])
        if gap > 1e-6:
            sys.exit(f"HATA: katkıların toplamı skoru vermiyor ({gap}).")

    items, feeds = news.collect()
    data = dict(
        generated=now.isoformat(timespec="seconds"), today=str(today.date()),
        markets=views, history=hist, backtest=tests, news=items,
        meta=dict(pillars=PILLARS, pillar_weight=PILLAR_WEIGHT, markets=MARKETS, bands=BANDS, sources=SOURCES,
                  indicators=INDICATORS, feeds=feeds, feed_total=len(FEEDS), source_status=status, lags=score.LAG,
                  quarter_lag=score.QUARTER_LAG))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(clean(data), ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(f"\nYazıldı: {OUT.name}, {OUT.stat().st_size / 1024:.0f} KB, haber {len(items)}, "
          + ", ".join(f"{m} {v['score']:.1f} ({v['band']})" for m, v in views.items()))


if __name__ == "__main__":
    main()
