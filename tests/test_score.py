import numpy as np
import pandas as pd
import pytest

from pipeline import score
from pipeline.config import INDICATORS, MARKETS, PILLARS, SOURCES
from pipeline.news import FINANCE, tags_of

TODAY = pd.Timestamp("2026-06-30")


@pytest.fixture(scope="module")
def raw():
    """Gerçekçi takvimli, rastgele seriler."""
    rng = np.random.default_rng(1)
    walk = lambda idx, lo=100.0, vol=0.01: pd.Series(lo * np.exp(np.cumsum(rng.normal(0, vol, len(idx)))), index=idx)
    d = pd.date_range("2015-01-01", TODAY, freq="D")
    b, w, q = pd.bdate_range("2010-01-01", TODAY), pd.date_range("2010-01-06", TODAY, freq="7D"), pd.date_range("2005-01-01", TODAY, freq="QS")
    out = {k: walk(w) for k in ("WALCL", "WTREGEN", "NFCI", "ICSA", "COT")}
    out["WALCL"] *= 1000
    out |= {k: walk(b) for k in ("RRPONTSYD", "DFII10", "DTWEXBGS", "BAA10Y", "VIX", "VIX3M", "SPX")}
    out |= {k: walk(q) for k in ("NCBEILQ027S", "GDP")}
    out |= {k: walk(d) for k in ("BTC", "MVRV", "FNG", "STABLE", "DVOL", "FUNDING")}
    return out


def test_percentile_matches_hand_count():
    s = pd.Series(np.random.default_rng(0).normal(size=900))
    got = score.percentile_score(s, 500, 1)
    w = s.iloc[-500:]
    assert got.iloc[-1] == pytest.approx(((w < w.iloc[-1]).sum() + 0.5) / 500 * 100)
    assert score.percentile_score(s, 500, -1).iloc[-1] == pytest.approx(100 - got.iloc[-1])
    assert got.iloc[: score.MIN_OBS - 1].isna().all()


@pytest.mark.parametrize("market", MARKETS)
def test_contributions_sum_to_score(raw, market):
    values, asof = score.build_values(raw, TODAY)
    r = score.score_market(market, values, asof)
    t = r["total"].dropna()
    assert len(t) > 1000 and t.between(0, 100).all()
    assert np.allclose(r["contrib"].sum(axis=1)[t.index], t)
    assert np.allclose(r["weights"].sum(axis=1)[t.index], 1)


def test_no_lookahead(raw):
    """Geçmiş bir günün skoru, sonradan gelen veriyle değişmemeli."""
    cut = pd.Timestamp("2024-03-15")
    past = {k: s[s.index <= cut] for k, s in raw.items()}
    for m in MARKETS:
        full = score.score_market(m, *score.build_values(raw, TODAY))["total"]
        then = score.score_market(m, *score.build_values(past, cut))["total"]
        assert full[cut] == pytest.approx(then[cut])


def test_stale_indicator_drops_and_weight_moves(raw):
    old = {**raw, "FNG": raw["FNG"][: TODAY - pd.Timedelta(days=30)]}
    r = score.score_market("kripto", *score.build_values(old, TODAY))
    assert r["weights"].at[TODAY, "fng"] == 0
    assert r["weights"].at[TODAY, "funding"] == pytest.approx(0.25)
    assert r["contrib"].loc[TODAY].sum() == pytest.approx(r["total"][TODAY])


def test_missing_source_does_not_crash(raw):
    less = {k: s for k, s in raw.items() if k not in ("COT", "DVOL")}
    for m in MARKETS:
        assert np.isfinite(score.score_market(m, *score.build_values(less, TODAY))["total"][TODAY])


def test_bands():
    assert [score.band_of(x) for x in (0, 39.9, 40, 59.9, 60, 100)] == ["riskli", "riskli", "temkinli", "temkinli", "uygun", "uygun"]


def test_backtest_uses_next_close():
    days = pd.date_range("2022-01-01", periods=400)
    price = pd.Series(np.arange(100.0, 500.0), index=days)
    total = pd.Series(np.linspace(10, 90, 400), index=days)
    r = score.backtest(total, price, horizons=(30,), draws=20)["horizons"]["30"]
    first = price.iloc[31] / price.iloc[1] - 1
    assert r["all"]["n"] == 400 - 31
    assert r["rows"][0]["p90"] < first * 100 + 1e-9 and r["all"]["dd"] == 0


def test_config_is_consistent():
    assert len({i["key"] for i in INDICATORS}) == len(INDICATORS)
    for i in INDICATORS:
        assert i["pillar"] in PILLARS and i["source"] in SOURCES and i["direction"] in (1, -1)


def test_news_filter():
    assert "Fed" in tags_of("Fed holds rates steady as inflation cools")
    for noise in ("Lakers hold off Pacers as Williams defends late", "Man charged in Lowell stabbing", "Federated dinner second course"):
        assert not tags_of(noise) and not FINANCE.search(noise)
