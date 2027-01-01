"""
Public job sources that need no API key: remote-job boards and company career
boards hosted on common applicant-tracking systems (ATS).

Every adapter keeps the original posting URL in `external_url`, so the product
always links back to the source (attribution, and applicants apply where the
employer receives applications). Company lists are configurable
(GREENHOUSE_BOARDS, LEVER_BOARDS, ASHBY_BOARDS, SMARTRECRUITERS_COMPANIES) and
default to large employers whose public boards were verified live.
"""

import asyncio
import html
import re
import time
from datetime import UTC, datetime

import httpx

from app.core.config import settings
from app.domains.jobs.aggregators import base as aggregator_base
from app.domains.jobs.aggregators import robots
from app.domains.jobs.aggregators.ats_links import extract_boards
from app.domains.jobs.aggregators.base import (
    TRANSIENT_ERRORS,
    BaseAggregator,
    SourceDisabledError,
    SourceFetchError,
    parse_posted_at,
    request_with_retry,
    require_list,
    retry_after_seconds,
)
from app.domains.jobs.aggregators.board_lists import configured_boards
from app.domains.jobs.schemas import JobPostCreate

TIMEOUT = httpx.Timeout(20.0)
REMOTE_WORDS = ("remote", "anywhere", "distributed", "worldwide", "work from home")


def _remote(*parts: str | None) -> bool | None:
    text = " ".join(p for p in parts if p).lower()
    return True if any(w in text for w in REMOTE_WORDS) else None


def _boards(raw: str) -> list[str]:
    return [b.strip() for b in raw.split(",") if b.strip()]


def _shard(boards: list[str], now: datetime | None = None) -> list[str]:
    """This run's group of company boards: the groups rotate every 3 hours, so each
    company is fetched in full twice a day without one run doing all of them."""
    shards = max(1, settings.ATS_BOARD_SHARDS)
    hour = (now or datetime.now(UTC)).hour
    current = (hour // 3) % shards
    return [b for i, b in enumerate(sorted(boards)) if i % shards == current]


def _workplace(value: object) -> str | None:
    """A board's structured workplace type (Lever/Ashby workplaceType)."""
    key = str(value or "").lower().replace("-", "").replace("_", "").replace(" ", "")
    return {"remote": "remote", "hybrid": "hybrid", "onsite": "onsite", "inoffice": "onsite"}.get(key)


def _coord(coords: tuple[object, object] | None, i: int, bound: float) -> float | None:
    """(lat, lng)[i] as a float within ±bound; None when missing or invalid."""
    if not coords:
        return None
    try:
        value = float(str(coords[i]))
    except (TypeError, ValueError, IndexError):
        return None
    return value if -bound <= value <= bound and value == value else None


def _title_case(token: str) -> str:
    return token.replace("-", " ").replace("_", " ").title()


class _Board(BaseAggregator):
    """Shared helpers: build a job, fetch many company boards concurrently."""

    # URL of one board's feed ("{board}" is replaced); used for robots.txt checks.
    board_url: str = ""
    # (offset, total) of this run's slice of a long board list (pick_boards).
    _rotation: tuple[int, int] | None = None

    def request_interval(self) -> float:
        """Seconds between two requests to this ATS: JOB_SOURCE_REQUEST_DELAY_SECONDS,
        raised by a source that rate-limits more strictly (robots.txt Crawl-delay
        still wins when larger). 0 turns pacing off (tests)."""
        return settings.JOB_SOURCE_REQUEST_DELAY_SECONDS

    def board_tokens(self) -> list[str]:
        """This source's company boards: staff-managed rows when loaded, else the
        bundled data file + setting."""
        if self.boards is not None:
            return list(self.boards)
        return configured_boards(self.source_name)

    def pick_boards(self, boards: list[str]) -> list[str]:
        """This run's boards. Short lists keep the 3-hourly shard rotation; long
        lists (thousands of companies) are walked ATS_BOARDS_PER_RUN at a time from
        the checkpoint offset, so every board is refreshed once per full cycle
        within the VM's request budget."""
        per_run = max(1, settings.ATS_BOARDS_PER_RUN)
        ordered = sorted(boards, key=str.lower)
        if len(ordered) <= per_run:
            return _shard(ordered)
        offset = int(self.cursor.get("offset", 0) or 0) % len(ordered)
        batch = ordered[offset : offset + per_run]
        if len(batch) < per_run:
            batch += ordered[: per_run - len(batch)]
        self.next_cursor = {"offset": (offset + per_run) % len(ordered), "boards": len(ordered)}
        # _many moves the offset only past the boards it reached in time.
        self._rotation = (offset, len(ordered))
        return batch

    def _job(
        self,
        *,
        ext_id: str,
        title: str,
        company: str,
        url: str | None,
        description: str,
        location: str | None,
        job_type: str | None = None,
        remote: bool | None = None,
        period: object = None,
        salary: tuple[float | None, float | None, str | None] = (None, None, None),
        tags: list[str] | None = None,
        posted_at: object = None,
        workplace: str | None = None,
        city: str | None = None,
        coords: tuple[object, object] | None = None,
        country_code: str | None = None,
    ) -> JobPostCreate | None:
        title = self.clean_text(title)
        if not title:
            return None
        # Board discovery: other ATS career sites linked from this posting (no requests).
        self.discovered |= extract_boards(url, description)
        description = (self.clean_rich_text(description) or title)[
            : settings.JOB_DESCRIPTION_MAX_CHARS
        ]
        location = self.clean_text(location) or "Not specified"
        low, high, currency = salary
        code = str(currency or "").strip().upper()
        if not re.fullmatch("[A-Z]{3}", code):
            # The required column defaults to USD even on jobs without pay.
            # Never attach that default to an amount in an unknown currency.
            low, high, code = None, None, "USD"
        unit = str(period or "").strip().lower()
        unit = {"annually": "year", "annual": "year", "yearly": "year", "monthly": "month",
                "weekly": "week", "daily": "day", "hourly": "hour"}.get(unit, unit)
        # Column limits (VARCHAR 255): multi-city locations can be far longer.
        return self.build(
            title=title[:255],
            description=description,
            company_name=(self.clean_text(company) or "Unknown Company")[:255],
            location=location if len(location) <= 255 else location[:252].rsplit(",", 1)[0] + "…",
            is_remote=_remote(location, title) if remote is None else remote,
            job_type=self.normalize_job_type(job_type),
            skills=self.extract_skills(f"{title} {' '.join(tags or [])} {description}"),
            external_id=f"{self.source_name.lower()}_{ext_id}"[:255],
            external_url=url,
            source=self.source_name,
            salary_min=low,
            salary_max=high,
            salary_period=unit if (low or high) and unit in {"hour", "day", "week", "month", "year", "project"} else None,
            currency=code,
            posted_at=parse_posted_at(posted_at),
            workplace_type=_workplace(workplace),
            city=self.clean_text(city)[:80] or None,
            latitude=_coord(coords, 0, 90),
            longitude=_coord(coords, 1, 180),
            country_code=country_code,
        )

    async def _many(self, boards: list[str], fetch, limit: int) -> list[JobPostCreate]:
        """Fetch boards concurrently; one bad board never fails the whole source."""
        # Few boards in memory at once (small instances), and a polite pause per request.
        sem = asyncio.Semaphore(max(1, settings.ATS_BOARD_CONCURRENCY))
        interval = self.request_interval()
        limiter = robots.HostLimiter(interval)
        answered = blocked = 0
        reached: set[str] = set()
        rotation = self._rotation
        self._rotation = None
        async with httpx.AsyncClient(
            timeout=TIMEOUT,
            follow_redirects=True, event_hooks={"response": [robots.check_redirect]},
            headers={"User-Agent": robots.user_agent()},
        ) as client:

            async def one(board: str) -> list[JobPostCreate]:
                async with sem:
                    if self.out_of_time():
                        return []  # the run's time budget is spent; next run resumes here
                    reached.add(board)
                    try:
                        nonlocal answered, blocked
                        url = self.board_url.format(board=board) if self.board_url else ""
                        if url and not await robots.allowed(client, url):
                            blocked += 1
                            return []
                        if interval > 0:
                            # Per-ATS pacing (robots.txt Crawl-delay wins if larger).
                            await limiter.wait(url or f"https://{board}/")
                        result = await fetch(client, board)
                        answered += 1
                        self.board_outcomes[board] = 200
                        return result
                    except httpx.HTTPStatusError as exc:
                        self.board_outcomes[board] = exc.response.status_code
                        return []
                    except Exception:
                        return []

            results = await asyncio.gather(*(one(b) for b in boards))
        if rotation is not None and len(reached) < len(boards):
            # Checkpoint at the first board this run did not reach.
            done = next(i for i, b in enumerate(boards) if b not in reached)
            offset, total = rotation
            self.next_cursor = {"offset": (offset + done) % total, "boards": total}
        if boards and blocked == len(boards):
            raise SourceDisabledError("robots.txt disallows this source's feed")
        if boards and not answered:
            raise SourceFetchError("no board answered")
        # Interleave boards so the per-run limit is shared fairly between companies.
        jobs: list[JobPostCreate] = []
        for i in range(max((len(r) for r in results), default=0)):
            for r in results:
                if i < len(r):
                    jobs.append(r[i])
        return jobs[:limit]


class GreenhouseAggregator(_Board):
    source_name = "GREENHOUSE"
    # Public Job Board API (docs.greenhouse.io/job-board): unauthenticated GET for career sites.
    board_url = "https://boards-api.greenhouse.io/v1/boards/{board}/jobs"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        async def fetch(client: httpx.AsyncClient, board: str) -> list[JobPostCreate]:
            r = await client.get(
                f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs",
                params={"content": "true"},
            )
            r.raise_for_status()
            company = board.replace("-", " ").title()
            out = []
            for it in require_list(r.json(), "jobs"):
                job = self._job(
                    ext_id=f"{board}_{it.get('id')}",
                    title=it.get("title", ""),
                    company=company,
                    url=it.get("absolute_url"),
                    description=html.unescape(it.get("content") or ""),
                    location=(it.get("location") or {}).get("name"),
                    posted_at=it.get("first_published") or it.get("updated_at"),
                )
                if job:
                    out.append(job)
            return out

        return await self._many(self.pick_boards(self.board_tokens()), fetch, limit)


class LeverAggregator(_Board):
    source_name = "LEVER"
    # Lever postings API (public, no key) for employer job sites.
    board_url = "https://api.lever.co/v0/postings/{board}"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        async def fetch(client: httpx.AsyncClient, board: str) -> list[JobPostCreate]:
            r = await client.get(self.board_url.format(board=board), params={"mode": "json"})
            r.raise_for_status()
            out = []
            for it in require_list(r.json()):
                cat = it.get("categories") or {}
                job = self._job(
                    ext_id=f"{board}_{it.get('id')}",
                    title=it.get("text", ""),
                    company=board.title(),
                    url=it.get("hostedUrl"),
                    description=it.get("descriptionPlain") or it.get("description") or "",
                    location=cat.get("location"),
                    job_type=cat.get("commitment"),
                    remote=(it.get("workplaceType") == "remote") if it.get("workplaceType") else None,
                    workplace=it.get("workplaceType"),
                    tags=[cat.get("team") or ""],
                    posted_at=it.get("createdAt"),
                )
                if job:
                    out.append(job)
            return out

        return await self._many(self.pick_boards(self.board_tokens()), fetch, limit)


class LeverEUAggregator(LeverAggregator):
    """Lever's EU region: the same public postings API, served from api.eu.lever.co for
    employers whose Lever account is hosted in the EU (career sites on jobs.eu.lever.co).
    Those boards answer 404 on api.lever.co, so they need their own list."""

    source_name = "LEVER_EU"
    board_url = "https://api.eu.lever.co/v0/postings/{board}"


class GemAggregator(_Board):
    """Gem ATS Job Board API: public GET of an employer's live job posts, offered by
    Gem for custom career pages (help.gem.com, "The Job Board API", read 2027-01-01).
    ``location_type`` (remote / hybrid / in_office) is the employer's own field."""

    source_name = "GEM"
    board_url = "https://api.gem.com/job_board/v0/{board}/job_posts/"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        async def fetch(client: httpx.AsyncClient, board: str) -> list[JobPostCreate]:
            r = await client.get(self.board_url.format(board=board))
            r.raise_for_status()
            out = []
            for it in require_list(r.json()):
                if not isinstance(it, dict):
                    continue
                kind = str(it.get("location_type") or "").lower().replace("-", "_")
                workplace = {"remote": "remote", "hybrid": "hybrid", "in_office": "onsite", "onsite": "onsite"}.get(kind)
                dept = next(
                    (d.get("name") for d in it.get("departments") or [] if isinstance(d, dict)), ""
                )
                job = self._job(
                    ext_id=f"{board}_{it.get('id')}",
                    title=it.get("title", ""),
                    company=_title_case(board.lstrip("-")),
                    url=it.get("absolute_url"),
                    description=it.get("content") or it.get("content_plain") or "",
                    location=(it.get("location") or {}).get("name"),
                    job_type=it.get("employment_type"),
                    # Only the structured field decides; absent means unknown.
                    remote=(workplace == "remote") if workplace else None,
                    workplace=workplace,
                    tags=[dept or ""],
                    posted_at=it.get("first_published_at") or it.get("created_at"),
                )
                if job:
                    out.append(job)
            return out

        return await self._many(self.pick_boards(self.board_tokens()), fetch, limit)


class AshbyAggregator(_Board):
    source_name = "ASHBY"
    # Ashby public job-posting API (no key).
    board_url = "https://api.ashbyhq.com/posting-api/job-board/{board}"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        async def fetch(client: httpx.AsyncClient, board: str) -> list[JobPostCreate]:
            r = await client.get(
                f"https://api.ashbyhq.com/posting-api/job-board/{board}",
                params={"includeCompensation": "true"},
            )
            r.raise_for_status()
            out = []
            for it in require_list(r.json(), "jobs"):
                if it.get("isListed") is False:
                    continue
                job = self._job(
                    ext_id=f"{board}_{it.get('id')}",
                    title=it.get("title", ""),
                    company=board.title(),
                    url=it.get("jobUrl"),
                    description=it.get("descriptionPlain") or it.get("descriptionHtml") or "",
                    location=it.get("location"),
                    job_type=it.get("employmentType"),
                    remote=it.get("isRemote") if isinstance(it.get("isRemote"), bool) else None,
                    workplace=it.get("workplaceType"),
                    tags=[it.get("department") or ""],
                    posted_at=it.get("publishedAt"),
                )
                if job:
                    out.append(job)
            return out

        return await self._many(self.pick_boards(self.board_tokens()), fetch, limit)


class SmartRecruitersAggregator(_Board):
    source_name = "SMARTRECRUITERS"
    # Posting API. api.smartrecruiters.com/robots.txt (Nov 2026) disallows all
    # agents but LinkedInBot, so the robots check keeps this source off.
    board_url = "https://api.smartrecruiters.com/v1/companies/{board}/postings"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        async def fetch(client: httpx.AsyncClient, company: str) -> list[JobPostCreate]:
            r = await client.get(
                f"https://api.smartrecruiters.com/v1/companies/{company}/postings",
                params={"limit": 100},
            )
            r.raise_for_status()
            out = []
            for it in require_list(r.json(), "content"):
                loc = it.get("location") or {}
                place = ", ".join(x for x in (loc.get("city"), loc.get("country", "").upper()) if x)
                dept = (it.get("department") or {}).get("label") or ""
                job = self._job(
                    ext_id=f"{company}_{it.get('id')}",
                    title=it.get("name", ""),
                    company=company,
                    url=f"https://jobs.smartrecruiters.com/{company}/{it.get('id')}",
                    description=f"{it.get('name', '')} — {dept}".strip(" —"),
                    location=("Remote" if loc.get("remote") else place) or None,
                    job_type=(it.get("typeOfEmployment") or {}).get("label"),
                    remote=loc.get("remote") if isinstance(loc.get("remote"), bool) else None,
                    tags=[dept],
                    posted_at=it.get("releasedDate"),
                )
                if job:
                    out.append(job)
            return out

        return await self._many(self.pick_boards(self.board_tokens()), fetch, limit)


class WorkableAggregator(_Board):
    """Workable public job-board widget API (no key), one call per account."""

    source_name = "WORKABLE"
    board_url = "https://apply.workable.com/api/v1/widget/accounts/{board}"

    def request_interval(self) -> float:
        # apply.workable.com answers 429 at one request a second (checked 2027-01-01).
        base = settings.JOB_SOURCE_REQUEST_DELAY_SECONDS
        return max(base, settings.WORKABLE_REQUEST_INTERVAL_SECONDS) if base > 0 else 0.0

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        async def fetch(client: httpx.AsyncClient, account: str) -> list[JobPostCreate]:
            r = await client.get(
                f"https://apply.workable.com/api/v1/widget/accounts/{account}",
                params={"details": "true"},
            )
            r.raise_for_status()
            payload = r.json()
            company = (payload.get("name") if isinstance(payload, dict) else None) or account
            out = []
            for it in require_list(payload, "jobs"):
                place = ", ".join(
                    x for x in (it.get("city"), it.get("state"), it.get("country")) if x
                )
                remote = it.get("telecommuting")
                job = self._job(
                    ext_id=f"{account}_{it.get('shortcode') or it.get('code')}",
                    title=it.get("title", ""),
                    company=company,
                    url=it.get("url") or it.get("shortlink"),
                    description=it.get("description") or "",
                    location=("Remote" + (f" ({place})" if place else "")) if remote else place,
                    job_type=it.get("employment_type"),
                    remote=remote if isinstance(remote, bool) else None,
                    tags=[it.get("department") or ""],
                    posted_at=it.get("published_on") or it.get("created_at"),
                )
                if job:
                    out.append(job)
            return out

        return await self._many(self.pick_boards(self.board_tokens()), fetch, limit)


_NAMED_ENTITY = re.compile(rb"&([A-Za-z][A-Za-z0-9]{1,31});")
_XML_ENTITIES = {b"amp", b"lt", b"gt", b"quot", b"apos"}


def _html_entities_to_numeric(body: bytes) -> bytes:
    """Some feeds (e.g. NoDesk) use HTML named entities such as &rsquo; that are
    not defined in XML; rewrite them as numeric references (no DTD is loaded)."""
    from html.entities import name2codepoint

    def sub(m: re.Match[bytes]) -> bytes:
        name = m.group(1)
        if name in _XML_ENTITIES:
            return m.group(0)
        cp = name2codepoint.get(name.decode("ascii"))
        return f"&#{cp};".encode() if cp else b"&amp;" + name + b";"

    return _NAMED_ENTITY.sub(sub, body)


def _rss_items(body: bytes) -> list[dict[str, str]]:
    """RSS 2.0 <item>s as flat dicts of child tag -> text. Entities are not
    resolved and nothing is fetched (untrusted XML)."""
    from lxml import etree

    parser = etree.XMLParser(resolve_entities=False, no_network=True, huge_tree=False)
    try:
        root = etree.fromstring(_html_entities_to_numeric(body), parser=parser)
    except etree.XMLSyntaxError as exc:
        raise SourceFetchError("malformed RSS") from exc
    if root is None or root.find("channel") is None:
        raise SourceFetchError("payload is not RSS")
    items = []
    for item in root.iter("item"):
        items.append(
            {
                etree.QName(child).localname: (child.text or "").strip()
                for child in item
                if isinstance(child.tag, str)
            }
        )
    return items


class WeWorkRemotelyAggregator(_Board):
    """We Work Remotely category RSS feeds (public, no key). Item titles are
    "Company: Role"; each job links back to the posting on weworkremotely.com."""

    source_name = "WEWORKREMOTELY"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        async def fetch(client: httpx.AsyncClient, feed: str) -> list[JobPostCreate]:
            r = await client.get(f"https://weworkremotely.com/categories/{feed}.rss")
            r.raise_for_status()
            out = []
            for it in _rss_items(r.content):
                company, _, role = (it.get("title") or "").partition(":")
                if not role:
                    company, role = "", company
                link = it.get("link") or it.get("guid")
                job = self._job(
                    ext_id=(link or "").rstrip("/").rsplit("/", 1)[-1] or str(it.get("guid")),
                    title=role,
                    company=company,
                    url=link,
                    description=it.get("description") or "",
                    location="Remote" + (f" ({it['region']})" if it.get("region") else ""),
                    job_type=it.get("type"),
                    remote=True,
                    tags=[it.get("category") or ""],
                    posted_at=it.get("pubDate"),
                )
                if job:
                    out.append(job)
            return out

        return await self._many(_boards(settings.WEWORKREMOTELY_FEEDS), fetch, limit)


async def _cursor_jobs(
    url: str, limit: int, page_size: int, agg: BaseAggregator | None = None
) -> list[dict]:
    """Walk only the requested inventory, preserving opaque cursors and bounding loops.
    Requests retry 429 (Retry-After) and transient errors; a page that still fails
    keeps the pages already read when `agg` is given (agg.partial_error)."""
    items: list[dict] = []
    cursor: str | None = None
    seen: set[str] = set()
    size_key = "count" if "jobicy.com" in url else "limit"
    async with httpx.AsyncClient(
        timeout=TIMEOUT, headers={"User-Agent": robots.user_agent()}
    ) as client:
        while len(items) < limit:
            if agg is not None and agg.out_of_time():
                break
            params: dict[str, str | int] = {size_key: min(page_size, limit)}
            if cursor:
                params["cursor"] = cursor
            try:
                response = await request_with_retry(client, "GET", url, params=params)
                response.raise_for_status()
                payload = response.json()
                batch = require_list(payload, "jobs")
            except Exception as exc:
                if agg is None:
                    if isinstance(exc, SourceFetchError):
                        raise
                    raise SourceFetchError(type(exc).__name__) from exc
                agg.page_failed(exc, len(items))
                break
            if not batch:
                break
            items.extend(batch)
            next_cursor = payload.get("nextCursor")
            if not next_cursor or len(items) >= limit:
                break
            if not isinstance(next_cursor, str) or next_cursor in seen:
                if agg is None:
                    raise SourceFetchError("invalid or repeated pagination cursor")
                agg.page_failed(SourceFetchError("repeated pagination cursor"), len(items))
                break
            seen.add(next_cursor)
            cursor = next_cursor
    return items[:limit]


class JobicyAggregator(_Board):
    source_name = "JOBICY"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        items = await _cursor_jobs("https://jobicy.com/api/jobs", limit, 100, self)
        out = []
        for it in items:
            job = self._job(
                ext_id=str(it.get("id")),
                title=it.get("jobTitle", ""),
                company=it.get("companyName", ""),
                url=it.get("url"),
                description=it.get("jobDescription") or it.get("jobExcerpt") or "",
                location=f"Remote ({it.get('jobGeo')})" if it.get("jobGeo") else "Remote",
                job_type=(it.get("jobType") or [None])[0],
                remote=True,
                tags=it.get("jobIndustry") or [],
                period="year",
                salary=(
                    it.get("annualSalaryMin"),
                    it.get("annualSalaryMax"),
                    it.get("salaryCurrency"),
                ),
                posted_at=it.get("pubDate"),
            )
            if job:
                out.append(job)
        return out[:limit]


class HimalayasAggregator(_Board):
    """Himalayas' browse API, newest first, 20 per page behind opaque cursors.

    Polite and resumable (F085): one request every MIN_GAP_SECONDS, twice as slow for
    the rest of a run after a 429; a Retry-After that does not fit the run's time
    budget ends the run instead of waiting past it. The sweep position is saved in
    the import checkpoint (`next_cursor`), so the next run continues where this one
    stopped, after first reading the new postings at the head of the feed.
    """

    source_name = "HIMALAYAS"
    URL = "https://himalayas.app/jobs/api"
    PAGE_SIZE = 20
    MIN_GAP_SECONDS = 2.0  # 30 requests a minute at most
    HEAD_MAX_PAGES = 25  # New postings read before resuming the sweep
    ATTEMPTS = 3

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        items = await self._walk(limit)
        out = []
        for it in items[:limit]:
            restrictions = it.get("locationRestrictions") or []
            job = self._job(
                ext_id=str(it.get("guid") or it.get("applicationLink")),
                title=it.get("title", ""),
                company=it.get("companyName", ""),
                url=it.get("applicationLink"),
                description=it.get("description") or it.get("excerpt") or "",
                location="Remote" + (f" ({', '.join(restrictions[:3])})" if restrictions else ""),
                job_type=it.get("employmentType"),
                remote=True,
                tags=it.get("categories") or [],
                period=it.get("salaryPeriod") or it.get("salary_period"),
                salary=(it.get("minSalary"), it.get("maxSalary"), it.get("currency")),
                posted_at=it.get("pubDate"),
            )
            if job:
                out.append(job)
        return out

    async def _walk(self, limit: int) -> list[dict]:
        state = self.cursor or {}
        sweep = state.get("sweep") if isinstance(state.get("sweep"), str) else None
        done = int(state.get("swept") or 0) if sweep else 0
        newest = state.get("newest") if isinstance(state.get("newest"), str) else None
        self._gap = self.MIN_GAP_SECONDS
        self._last: float | None = None
        items: list[dict] = []
        seen_ids: set[str] = set()
        top: str | None = None

        def keep(batch: list[dict]) -> None:
            nonlocal top
            for it in batch:
                key = it.get("guid") or it.get("applicationLink")
                if not key or str(key) not in seen_ids:
                    seen_ids.add(str(key))
                    items.append(it)
                stamp = it.get("pubDate")
                if isinstance(stamp, str) and (top is None or stamp > top):
                    top = stamp

        async with httpx.AsyncClient(timeout=TIMEOUT, headers={"User-Agent": robots.user_agent()}) as client:
            stop: str | None = None
            if sweep and newest:
                # Changes first: postings newer than the last run's newest, then resume.
                cursor: str | None = None
                for _ in range(self.HEAD_MAX_PAGES):
                    page = await self._page(client, cursor, len(items))
                    if isinstance(page, str):
                        stop = page
                        break
                    batch, cursor = page
                    fresh = [it for it in batch if not isinstance(it.get("pubDate"), str) or it["pubDate"] > newest]
                    keep(fresh)
                    if len(fresh) < len(batch) or not cursor or len(items) >= limit:
                        break
            cursor = sweep
            walked: set[str] = set()
            while stop is None and len(items) < limit:
                page = await self._page(client, cursor, len(items))
                if isinstance(page, str):
                    stop = page
                    break
                batch, next_cursor = page
                keep(batch)
                done += len(batch)
                if not batch or not next_cursor:
                    cursor = None  # The sweep reached the end of the feed.
                    break
                if next_cursor in walked:
                    self.page_failed(SourceFetchError("repeated pagination cursor"), len(items))
                    cursor = None
                    break
                walked.add(next_cursor)
                cursor = next_cursor
            else:
                if stop is None and cursor is not None:
                    stop = "limit"
        finished = stop is None and cursor is None
        self.next_cursor = {
            "sweep": None if finished else cursor,
            "swept": 0 if finished else done,
            "newest": max(filter(None, [newest, top]), default=None),
        }
        if not finished and stop not in (None, "limit"):
            self.partial_error = f"{stop}; resumes at job {done + 1:,} on the next run"
        return items[:limit]

    async def _page(
        self, client: httpx.AsyncClient, cursor: str | None, fetched: int
    ) -> tuple[list[dict], str | None] | str:
        """One page, or why the run stops here: out of time or rate limited (with the
        checkpoint kept). Other failures behave as on every board (page_failed)."""
        params: dict[str, str | int] = {"limit": self.PAGE_SIZE}
        if cursor:
            params["cursor"] = cursor
        for attempt in range(1, self.ATTEMPTS + 1):
            if not await self._wait(self._gap if self._last is not None else 0.0):
                return "stopped before the time limit"
            self._last = time.monotonic()
            try:
                response = await client.get(self.URL, params=params)
            except TRANSIENT_ERRORS as exc:
                if attempt == self.ATTEMPTS:
                    self.page_failed(exc, fetched)
                    return type(exc).__name__
                continue
            if response.status_code == 429:
                self._gap *= 2  # Slower for the rest of this run.
                hinted = retry_after_seconds(response.headers.get("retry-after"))
                wait = hinted if hinted is not None else self._gap * 2**attempt
                if (
                    attempt == self.ATTEMPTS
                    or wait > aggregator_base.RETRY_MAX_WAIT_SECONDS
                    or not await self._wait(wait)
                ):
                    return "HTTP 429 (rate limited)"
                continue
            if response.status_code in (502, 503, 504) and attempt < self.ATTEMPTS:
                continue
            try:
                response.raise_for_status()
                payload = response.json()
                batch = require_list(payload, "jobs")
            except Exception as exc:
                self.page_failed(exc, fetched)
                return str(exc) if isinstance(exc, SourceFetchError) else type(exc).__name__
            next_cursor = payload.get("nextCursor")
            return batch, next_cursor if isinstance(next_cursor, str) and next_cursor else None
        raise AssertionError("unreachable")  # pragma: no cover

    async def _wait(self, seconds: float) -> bool:
        """Sleep until `seconds` after the last request; False if that passes the deadline."""
        due = (self._last if self._last is not None else time.monotonic()) + seconds
        if self.deadline is not None and due >= self.deadline:
            return False
        delay = due - time.monotonic()
        if delay > 0:
            await aggregator_base._sleep(delay)
        return True


class WorkingNomadsAggregator(_Board):
    source_name = "WORKINGNOMADS"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        if not settings.WORKINGNOMADS_PERMISSION_CONFIRMED:
            raise SourceDisabledError(
                "Written Working Nomads redistribution permission not confirmed"
            )
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                r = await client.get("https://www.workingnomads.com/api/exposed_jobs/")
                r.raise_for_status()
                items = require_list(r.json())
        except Exception as e:
            raise SourceFetchError(type(e).__name__) from e
        out = []
        for it in items[:limit]:
            tags = [t.strip() for t in (it.get("tags") or "").split(",") if t.strip()]
            job = self._job(
                ext_id=str(it.get("url")),
                title=it.get("title", ""),
                company=it.get("company_name", ""),
                url=it.get("url"),
                description=it.get("description") or "",
                location=it.get("location") or "Remote",
                remote=True,
                tags=[it.get("category_name") or "", *tags],
                posted_at=it.get("pub_date"),
            )
            if job:
                out.append(job)
        return out


class AdzunaAggregator(_Board):
    """Adzuna (free developer key). Disabled until ADZUNA_APP_ID/ADZUNA_APP_KEY are set."""

    source_name = "ADZUNA"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        from app.domains.jobs.aggregators.base import SourceDisabledError

        if not settings.ADZUNA_LICENSE_CONFIRMED:
            raise SourceDisabledError("Adzuna production licence not confirmed")
        if not (settings.ADZUNA_APP_ID and settings.ADZUNA_APP_KEY):
            raise SourceDisabledError("ADZUNA_APP_ID/ADZUNA_APP_KEY not set")
        countries = _boards(settings.ADZUNA_COUNTRIES)
        per = max(10, min(50, limit // max(1, len(countries))))

        # Incremental: only postings newer than the last successful run (max_days_old).
        started = datetime.now(UTC)
        since = self.cursor.get("since")
        try:
            age = (started - datetime.fromisoformat(since)).days + 1 if since else 7
        except (TypeError, ValueError):
            age = 7
        max_days = max(1, min(settings.JOB_RETENTION_DAYS, age))

        async def fetch(client: httpx.AsyncClient, country: str) -> list[JobPostCreate]:
            out = []
            for page in range(1, max(1, settings.ADZUNA_MAX_PAGES) + 1):
                r = await client.get(
                    f"https://api.adzuna.com/v1/api/jobs/{country}/search/{page}",
                    params={
                        "app_id": settings.ADZUNA_APP_ID,
                        "app_key": settings.ADZUNA_APP_KEY,
                        "results_per_page": per,
                        "sort_by": "date",
                        "max_days_old": max_days,
                        "content-type": "application/json",
                    },
                )
                r.raise_for_status()
                results = require_list(r.json(), "results")
                for it in results:
                    job = self._job(
                        ext_id=f"{country}_{it.get('id')}",
                        title=it.get("title", ""),
                        company=(it.get("company") or {}).get("display_name", ""),
                        url=it.get("redirect_url"),
                        description=it.get("description") or "",
                        location=(it.get("location") or {}).get("display_name"),
                        job_type=it.get("contract_type") or it.get("contract_time"),
                        period=it.get("salary_period"),
                        salary=(it.get("salary_min"), it.get("salary_max"), None),
                        posted_at=it.get("created"),
                    )
                    if job:
                        out.append(job)
                if len(results) < per:
                    break
            return out

        self.next_cursor = {"since": started.isoformat()}
        return await self._many(countries, fetch, limit)


class JoobleAggregator(_Board):
    """Jooble (free key, 500 requests per key in total: one request per run)."""

    source_name = "JOOBLE"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        from app.domains.jobs.aggregators.base import SourceDisabledError

        if not settings.JOOBLE_API_KEY:
            raise SourceDisabledError("JOOBLE_API_KEY not set")
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                r = await client.post(
                    f"https://jooble.org/api/{settings.JOOBLE_API_KEY}",
                    json={"keywords": settings.JOOBLE_KEYWORDS, "location": "", "page": 1},
                )
                r.raise_for_status()
                items = require_list(r.json(), "jobs")
        except Exception as e:
            raise SourceFetchError(type(e).__name__) from e
        out = []
        for it in items[:limit]:
            job = self._job(
                ext_id=str(it.get("id")),
                title=it.get("title", ""),
                company=it.get("company", ""),
                url=it.get("link"),
                description=it.get("snippet") or "",
                location=it.get("location"),
                job_type=it.get("type"),
                posted_at=it.get("updated"),
            )
            if job:
                out.append(job)
        return out


ROLE_WORDS = re.compile(
    r"engineer|developer|programmer|designer|manager|scientist|analyst|architect|"
    r"\blead\b|head of|director|researcher|recruiter|writer|marketer|sales|support|"
    r"devops|\bsre\b|\bqa\b|founding|\broles?\b|positions|intern|specialist|consultant",
    re.I,
)


class HackerNewsAggregator(_Board):
    """Hacker News "Ask HN: Who is hiring?" (monthly), via the free Algolia HN API.
    Each top-level post is one employer: "Company | Role | Location | Remote | ...";
    the job links back to the post."""

    source_name = "HACKERNEWS"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                s = await client.get(
                    "https://hn.algolia.com/api/v1/search_by_date",
                    params={
                        "tags": "story,author_whoishiring",
                        "query": "who is hiring",
                        "hitsPerPage": 5,
                    },
                )
                s.raise_for_status()
                story = next(
                    h for h in s.json()["hits"] if h["title"].startswith("Ask HN: Who is hiring?")
                )
                r = await client.get(f"https://hn.algolia.com/api/v1/items/{story['objectID']}")
                r.raise_for_status()
                posts = r.json().get("children", [])
        except Exception as e:
            raise SourceFetchError(type(e).__name__) from e
        out = []
        for p in posts:
            text = p.get("text") or ""
            if not text or not p.get("id"):
                continue
            first = html.unescape(text.split("<p>")[0])
            parts = [self.clean_text(x) for x in first.split("|") if self.clean_text(x)]
            if len(parts) < 2:
                continue
            company = (
                re.sub(
                    r"\s*(https?://\S+|\(?[\w.-]+\.(com|io|ai|co|dev|org|net)\)?)\s*", " ", parts[0]
                ).strip()
                or parts[0]
            )
            role = next((x for x in parts[1:] if ROLE_WORDS.search(x) and "http" not in x), "")
            if not role:
                continue
            # Prefer a field naming a place ("Berlin, Germany"), then a work mode.
            others = [x for x in parts[1:] if x != role and not ROLE_WORDS.search(x)]
            where = next((x for x in others if "," in x), "") or next(
                (
                    x
                    for x in others
                    if any(w in x.lower() for w in (*REMOTE_WORDS, "onsite", "hybrid"))
                ),
                "",
            )
            job = self._job(
                ext_id=str(p["id"]),
                title=role,
                company=company,
                url=f"https://news.ycombinator.com/item?id={p['id']}",
                description=html.unescape(text),
                location=where or "See post",
                remote=_remote(first) or None,
                tags=parts[2:],
                posted_at=p.get("created_at"),
            )
            if job:
                out.append(job)
        return out[:limit]
