"""Haber başlıklarını RSS'ten toplar. Yalnızca başlık, kaynak, saat ve bağlantı tutulur; metin kopyalanmaz.

Haberler skora girmez.
"""
import calendar
import html
import re
import time
from concurrent.futures import ThreadPoolExecutor

import feedparser

from .config import FEEDS
from .fetch import http

HOUR = 3600
MAX_AGE = 72 * HOUR
MAX_AGE_OFFICIAL = 14 * 24 * HOUR
PER_SOURCE = 4
PER_CATEGORY = 24

# Etiketler kelime sınırıyla aranır. Kişi soyadı aranmaz: "Williams" araması spor haberi de getirir.
TOPICS = [
    ("Fed", r"fed|fomc|federal reserve"),
    ("Faiz", r"rate (?:cut|hike|decision)s?|interest rates?|monetary policy|central banks?"),
    ("Enflasyon", r"inflation|cpi|pce|consumer prices?|deflation|tariffs?"),
    ("Büyüme", r"gdp|recession|economy|economic|jobs? (?:report|market)|jobless|unemployment|payrolls?|consumer (?:confidence|spending)|retail sales"),
    ("Tahvil", r"treasur(?:y|ies)|bonds?|yields?"),
    ("Hisse", r"stocks?|equit(?:y|ies)|s&p(?: 500)?|nasdaq|dow|wall street|shares?|earnings|ipo"),
    ("Bitcoin", r"bitcoin|btc"),
    ("Ethereum", r"ethereum|ether|eth"),
    ("ETF", r"etfs?"),
    ("Stablecoin", r"stablecoins?|usdt|usdc|tether|circle"),
    ("Regülasyon", r"sec|cftc|regulat\w+|lawsuit|congress|senate|legislation|genius act|clarity act"),
    ("Güvenlik", r"hack(?:ed|er|ers|s)?|exploit(?:ed|s)?|stolen|breach"),
    ("Petrol ve altın", r"oil|crude|brent|gold|silver"),
]
TOPICS = [(name, re.compile(rf"(?<![\w-])(?:{pat})(?![\w-])", re.I)) for name, pat in TOPICS]
# Genel yayınların başlıklarında ek olarak kabul edilen finans kelimeleri
FINANCE = re.compile(r"(?<![\w-])(?:markets?|investors?|traders?|crypto\w*|banks?|banking|dollar|debt|deficit|"
                     r"hedge funds?|volatility|valuations?|rally|sell-?off|blockchain|token\w*|defi)(?![\w-])", re.I)


def tags_of(title):
    return [name for name, rx in TOPICS if rx.search(title)]


def clean(text):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", text or ""))).strip()


def read_feed(feed, now):
    try:
        parsed = feedparser.parse(http(feed["url"], timeout=25, tries=2))
        if not parsed.entries:
            raise ValueError("boş akış")
    except Exception as e:
        return feed, [], f"{type(e).__name__}: {e}"
    items = []
    limit = MAX_AGE_OFFICIAL if feed.get("official") else MAX_AGE
    for e in parsed.entries:
        title, link = clean(e.get("title")), (e.get("link") or "").strip()
        when = e.get("published_parsed") or e.get("updated_parsed")
        if not title or not when or not re.match(r"https?://", link):
            continue
        ts = calendar.timegm(when)
        if ts > now + HOUR or now - ts > limit:
            continue
        tags = tags_of(title)
        if feed.get("strict") and not set(tags) - {"Güvenlik"} and not FINANCE.search(title):
            continue
        items.append(dict(title=title[:220], url=link, source=feed["name"], cat=feed["cat"], ts=min(ts, int(now)),
                          tags=tags[:2], official=bool(feed.get("official"))))
    return feed, items, None


def key_of(title):
    return frozenset(w for w in re.findall(r"[a-z0-9$%.]+", title.lower()) if len(w) > 3)


def collect(log=print):
    now = time.time()
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(lambda f: read_feed(f, now), FEEDS))
    status, everything = [], []
    for feed, items, error in results:
        log(f"haber {feed['name']:22} {len(items):3} {error or ''}")
        status.append(dict(name=feed["name"], cat=feed["cat"], home=feed["home"], ok=error is None, count=len(items)))
        everything += items
    everything.sort(key=lambda i: -i["ts"])
    out, seen, per_source, per_cat = [], [], {}, {}
    for it in everything:
        k = key_of(it["title"])
        if any(k and len(k & s) / max(len(k | s), 1) >= 0.6 for s in seen):
            continue
        if per_source.get(it["source"], 0) >= PER_SOURCE or per_cat.get(it["cat"], 0) >= PER_CATEGORY:
            continue
        seen.append(k)
        per_source[it["source"]] = per_source.get(it["source"], 0) + 1
        per_cat[it["cat"]] = per_cat.get(it["cat"], 0) + 1
        out.append(it)
    return out, status
