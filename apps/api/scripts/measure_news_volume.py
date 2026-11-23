"""Measure how many external posts the news sources yield in 30 days.

Usage (from apps/api, network access needed; read-only, no database):

    .venv/bin/python -m scripts.measure_news_volume [--candidates FILE] [--json OUT]

For every feed in app/domains/social/data/news_feeds.json (or a candidates file
of `category|label|url` lines) it fetches the feed once, honouring robots.txt,
and counts items published in the last 30 days. Feeds only show their latest N
items, so for a feed whose window is shorter than 30 days the 30-day figure is
extrapolated from its rate (items / span). Also samples the API sources
(Hacker News, DEV, Mastodon hashtags) the same way.
"""

import argparse
import asyncio
import json
import sys
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from app.domains.social import news

WINDOW = timedelta(days=30)


def _rate(dates: list[datetime], now: datetime) -> tuple[int, float]:
    """(items within 30 days, estimated items per 30 days)."""
    recent = sorted(d for d in dates if d and now - d <= WINDOW)
    if not recent:
        return 0, 0.0
    span = max((now - recent[0]).total_seconds(), 3600.0)
    if span >= WINDOW.total_seconds() * 0.9 or len(recent) < 3:
        return len(recent), float(len(recent))
    return len(recent), len(recent) * WINDOW.total_seconds() / span


async def measure_feed(polite: news.Polite, row: dict[str, Any], now: datetime) -> dict[str, Any]:
    out = {**row, "ok": False, "items_30d_seen": 0, "est_30d": 0.0, "error": None}
    try:
        resp = await polite.get(row["url"])
        resp.raise_for_status()
        items = news.parse_feed(resp.content[: news.MAX_BODY_BYTES])
        if not items:
            out["error"] = "no items parsed"
            return out
        seen, est = _rate([i.published_at for i in items if i.published_at], now)
        out.update(ok=True, items=len(items), items_30d_seen=seen, est_30d=round(est, 1))
        out["images"] = sum(1 for i in items if i.image_url)
        out["authors"] = sum(1 for i in items if i.author)
    except (httpx.HTTPError, PermissionError, ValueError) as exc:
        out["error"] = f"{type(exc).__name__}: {str(exc)[:120]}"
    return out


async def measure_apis(polite: news.Polite, now: datetime) -> dict[str, Any]:
    res: dict[str, Any] = {}
    # Hacker News: the newest 500 story ids and the timestamps of both ends.
    base = "https://hacker-news.firebaseio.com/v0"
    ids = (await polite.get(f"{base}/newstories.json")).json()
    first = (await polite.fetch(f"{base}/item/{ids[0]}.json")).json()
    last = (await polite.fetch(f"{base}/item/{ids[-1]}.json")).json()
    span = max(first["time"] - last["time"], 1)
    res["NEWS_HN"] = round(len(ids) / span * WINDOW.total_seconds())
    # DEV: one page of 1000 newest articles.
    rows = (await polite.get("https://dev.to/api/articles/latest?per_page=1000&page=1")).json()
    items = news.parse_devto(rows)
    res["NEWS_DEVTO"] = round(_rate([i.published_at for i in items if i.published_at], now)[1])
    # Mastodon: each configured hashtag on each instance (40 newest each).
    conf = news.load_seed().get("mastodon", {})
    total = 0.0
    for inst in conf.get("instances", []):
        for tag in conf.get("hashtags", []):
            try:
                resp = await polite.get(f"https://{inst}/api/v1/timelines/tag/{tag}?limit=40")
                its = news.parse_mastodon(resp.json())
                total += _rate([i.published_at for i in its if i.published_at], now)[1]
            except (httpx.HTTPError, PermissionError, ValueError):
                continue
    res["NEWS_MASTODON_upper_bound"] = round(total)
    return res


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--candidates")
    ap.add_argument("--json")
    ap.add_argument("--no-apis", action="store_true")
    args = ap.parse_args()
    if args.candidates:
        rows = []
        for line in open(args.candidates):
            if line.strip():
                cat, label, url = line.strip().split("|", 2)
                rows.append({"category": cat, "label": label, "url": url})
    else:
        rows = news.seed_feeds()
    now = datetime.now(UTC)
    polite = news.Polite(news._default_fetch, delay=1.0)
    sem = asyncio.Semaphore(16)

    async def one(row: dict[str, Any]) -> dict[str, Any]:
        async with sem:
            return await measure_feed(polite, row, now)

    results = await asyncio.gather(*(one(r) for r in rows))
    ok = [r for r in results if r["ok"]]
    by_cat: dict[str, float] = {}
    for r in ok:
        by_cat[r["category"]] = by_cat.get(r["category"], 0) + r["est_30d"]
    summary: dict[str, Any] = {
        "measured_at": now.isoformat(),
        "feeds": len(rows),
        "feeds_ok": len(ok),
        "feeds_failed": len(rows) - len(ok),
        "feeds_est_30d": round(sum(r["est_30d"] for r in ok)),
        "by_category_est_30d": {k: round(v) for k, v in sorted(by_cat.items())},
    }
    if not args.no_apis:
        summary["apis_est_30d"] = await measure_apis(polite, now)
    print(json.dumps(summary, indent=2))
    if args.json:
        with open(args.json, "w") as fh:
            json.dump({"summary": summary, "results": results}, fh, indent=1, default=str)
    sys.stdout.flush()


if __name__ == "__main__":
    asyncio.run(main())
