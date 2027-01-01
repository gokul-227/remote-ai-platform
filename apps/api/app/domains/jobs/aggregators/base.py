import asyncio
import hashlib
import html
import logging
import random
import re
import unicodedata
from abc import ABC, abstractmethod
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import httpx
from pydantic import ValidationError

from app.domains.jobs.schemas import JobPostCreate

_MOJIBAKE_MARKER = re.compile(
    "[ÃÂâ][\u0080-\u00bf\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013-\u203a\u20ac\u2122]"
)
_MOJIBAKE_RUN = re.compile(
    "(?:[\u00c2-\u00f4][\u0080-\u00bf\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013-\u203a\u20ac\u2122]+)+"
)
_JOB_TYPES = {
    "fulltime": "full-time",
    "parttime": "part-time",
    "contract": "contract",
    "contractor": "contract",
    "freelance": "freelance",
    "freelancer": "freelance",
    "gig": "freelance",
    "internship": "internship",
    "temporary": "temporary",
    "temp": "temporary",
    "seasonal": "temporary",
    "intern": "internship",
    "volunteer": "volunteer",
    "volunteering": "volunteer",
    # Employment wording that means a salaried role, not freelance work.
    "permanent": "full-time",
    "fulltimepermanent": "full-time",
    "regular": "full-time",
    "vollzeit": "full-time",
    "festanstellung": "full-time",
    "cdi": "full-time",
    "contratadureeindeterminee": "full-time",
    "fixedterm": "temporary",
    "befristet": "temporary",
    "cdd": "temporary",
    "teilzeit": "part-time",
}


_BLOCK_TAGS = {
    "p",
    "div",
    "section",
    "article",
    "header",
    "footer",
    "ul",
    "ol",
    "table",
    "tr",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "blockquote",
    "pre",
    "hr",
}
_SKIP_TAGS = {"script", "style", "noscript", "template"}


class _TextWithStructure(HTMLParser):
    """HTML -> plain text that keeps paragraphs, headings and list items."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _SKIP_TAGS:
            self._skip += 1
        elif tag == "li":
            self.parts.append("\n- ")
        elif tag == "br":
            self.parts.append("\n")
        elif tag in _BLOCK_TAGS:
            self.parts.append("\n\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in _SKIP_TAGS:
            self._skip = max(0, self._skip - 1)
        elif tag in _BLOCK_TAGS or tag == "li":
            self.parts.append("\n\n" if tag in _BLOCK_TAGS else "\n")

    def handle_data(self, data: str) -> None:
        if not self._skip:
            self.parts.append(" ".join(data.split("\n")))


def _tidy_lines(text: str) -> str:
    """Collapse spaces within lines and blank-line runs; keep bullets together."""
    lines = [
        " ".join(line.split())
        for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    ]
    out: list[str] = []
    for line in lines:
        if line in {"-", ""}:
            if out and out[-1] != "":
                out.append("")
            continue
        # Consecutive bullets form one list, not one paragraph each.
        if line.startswith("- ") and len(out) >= 2 and out[-1] == "" and out[-2].startswith("- "):
            out.pop()
        out.append(line)
    return "\n".join(out).strip()


class SourceFetchError(Exception):
    """The source could not be read (transport error, non-200, malformed payload).
    Distinct from a valid empty feed: a failed fetch must never expire jobs.
    The message is a redacted category (status code or exception class), never
    a response body."""


def fetch_reason(exc: BaseException) -> str:
    """A short, redacted reason for an import failure: the class name plus the
    HTTP status or the first invalid field, never a body or a URL with keys."""
    name = type(exc).__name__
    status = getattr(getattr(exc, "response", None), "status_code", None)
    if status:
        return f"{name} {status}"
    errors = getattr(exc, "errors", None)
    if callable(errors):
        try:
            first = errors()[0]
            loc = ".".join(str(x) for x in first.get("loc", ()))
            return f"{name} ({loc}: {first.get('type')})"
        except Exception:  # noqa: S110 - fall back to the class name
            pass
    return name


TRANSIENT_STATUS = {408, 425, 429, 500, 502, 503, 504}


async def get_with_retry(
    client: Any, url: str, *, attempts: int = 3, base_delay: float = 1.0, **kw: Any
) -> Any:
    """GET with a short retry on dropped connections, timeouts, 429 and 5xx
    (Retry-After honoured, capped at 30 s). Raises the last error."""
    import asyncio

    import httpx

    last: BaseException | None = None
    for attempt in range(attempts):
        try:
            r = await client.get(url, **kw)
            if r.status_code in TRANSIENT_STATUS and attempt < attempts - 1:
                retry_after = r.headers.get("retry-after", "")
                delay = float(retry_after) if retry_after.isdigit() else base_delay * 2**attempt
                await asyncio.sleep(min(delay, 30.0))
                continue
            r.raise_for_status()
            return r
        except (httpx.TransportError, httpx.TimeoutException) as exc:
            last = exc
            if attempt < attempts - 1:
                await asyncio.sleep(base_delay * 2**attempt)
    assert last is not None
    raise last


class SourceDisabledError(Exception):
    """The source is intentionally not configured (e.g. missing API key)."""


logger = logging.getLogger("jobs.aggregators")

# Transport errors worth another attempt: the connection dropped mid-response
# (RemoteProtocolError), timed out or could not be opened.
TRANSIENT_ERRORS: tuple[type[Exception], ...] = (
    httpx.RemoteProtocolError,
    httpx.TimeoutException,
    httpx.ConnectError,
    httpx.ReadError,
    httpx.WriteError,
    httpx.PoolTimeout,
)
RETRY_STATUSES = {429, 502, 503, 504}
# Attempts per request, and the longest single wait (Retry-After above it is capped).
RETRY_ATTEMPTS = 4
RETRY_MAX_WAIT_SECONDS = 60.0
RETRY_BASE_SECONDS = 2.0
# Module-level so tests can make waits instant.
_sleep = asyncio.sleep


def retry_after_seconds(value: str | None) -> float | None:
    """Seconds from a Retry-After header (delta-seconds or HTTP date)."""
    if not value:
        return None
    value = value.strip()
    if value.isdigit():
        return float(value)
    try:
        when = parsedate_to_datetime(value)
    except (TypeError, ValueError, IndexError):
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=UTC)
    return max(0.0, (when - datetime.now(UTC)).total_seconds())


async def request_with_retry(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    *,
    attempts: int = RETRY_ATTEMPTS,
    sleep: Any = None,
    **kwargs: Any,
) -> httpx.Response:
    """One HTTP request with retries: 429/502/503/504 wait for Retry-After (else
    exponential backoff with jitter, capped at RETRY_MAX_WAIT_SECONDS) and transient
    transport errors back off the same way. Raises the last error (raise_for_status
    for statuses) when every attempt failed; other statuses are returned as is."""
    sleep = sleep or _sleep
    for attempt in range(1, attempts + 1):
        backoff = min(RETRY_MAX_WAIT_SECONDS, RETRY_BASE_SECONDS * 2 ** (attempt - 1))
        backoff += random.uniform(0, 1)  # noqa: S311 - jitter, not crypto
        try:
            response = await client.request(method, url, **kwargs)
        except TRANSIENT_ERRORS:
            if attempt == attempts:
                raise
            await sleep(backoff)
            continue
        if response.status_code in RETRY_STATUSES and attempt < attempts:
            hinted = retry_after_seconds(response.headers.get("retry-after"))
            await sleep(min(RETRY_MAX_WAIT_SECONDS, hinted if hinted is not None else backoff))
            continue
        return response
    raise AssertionError("unreachable")  # pragma: no cover


def require_list(payload: object, key: str | None = None) -> list:
    """The feed's job list, or SourceFetchError when the payload has an unexpected
    shape. A missing key is a malformed feed, not zero jobs."""
    if key is not None:
        if not isinstance(payload, dict) or key not in payload:
            raise SourceFetchError(f"payload missing '{key}'")
        payload = payload[key]
    if not isinstance(payload, list):
        raise SourceFetchError("payload is not a list")
    return payload


class BaseAggregator(ABC):
    source_name: str = "UNKNOWN"
    # Incremental fetch: the service sets `cursor` from the source's import
    # checkpoint before fetch_jobs; an adapter that pages by date or rotates
    # through company boards sets `next_cursor`, which is saved after a
    # successful import (a failed run keeps the old checkpoint).
    cursor: dict[str, Any]
    next_cursor: dict[str, Any] | None

    def __init__(self) -> None:
        self.cursor = {}
        self.next_cursor = None
        # Company boards for ATS adapters, loaded from job_source_boards by the
        # service; None means "use the bundled list + settings".
        self.boards: list[str] | None = None
        self.reset_run()

    def reset_run(self, deadline: float | None = None) -> None:
        """Per-run state, cleared by the service before every fetch."""
        # time.monotonic() after which the adapter stops fetching and checkpoints.
        self.deadline = deadline
        # Postings skipped because they failed validation (e.g. a 1-letter title).
        self.invalid = 0
        # Set when a checkpointed sweep stopped early on a transient error but
        # kept what it had fetched; the next run resumes from the checkpoint.
        self.partial_error: str | None = None
        # Company boards on other ATSes seen in this run's postings (discovery).
        self.discovered: set[tuple[str, str]] = set()
        # board token -> HTTP status of its fetch (404s retire dead boards).
        self.board_outcomes: dict[str, int] = {}
        # Full external ids the source reported as closed/removed in this run.
        self.removed_ids: list[str] = []
        # Set when this run finished a complete sweep of the source that started at
        # this time: postings not seen since then are gone.
        self.sweep_started: datetime | None = None
        # Records the source sent that failed validation (skipped, never fatal),
        # per offending field.
        self.invalid_records = 0
        self.invalid_fields: dict[str, int] = {}
        # Set when a page failed after retries but earlier pages were kept: the
        # redacted error category. The checkpoint resumes at the failed page.
        self.partial_error = None

    def build(self, **fields: Any) -> JobPostCreate | None:
        """JobPostCreate(**fields), or None (counted and logged by field) when the
        record fails validation: one bad record never fails the run."""
        try:
            return JobPostCreate(**fields)
        except ValidationError as exc:
            self.note_invalid(exc)
            return None

    def note_invalid(self, exc: Exception) -> None:
        self.invalid_records += 1
        self.invalid = self.invalid_records  # Keep the staff-console counter compatible.
        names = (
            [".".join(str(p) for p in e.get("loc", ())) or "record" for e in exc.errors()]
            if isinstance(exc, ValidationError)
            else [type(exc).__name__]
        )
        for name in names:
            self.invalid_fields[name] = self.invalid_fields.get(name, 0) + 1
        if self.invalid_records <= 5:
            logger.warning(
                "%s: skipped an invalid record (fields: %s)", self.source_name, ", ".join(names)
            )

    def safe_parse(self, parse: Any, item: Any) -> JobPostCreate | None:
        """parse(item), skipping (and counting) a record whose shape breaks the parser."""
        try:
            job: JobPostCreate | None = parse(item)
            return job
        except (ValidationError, ValueError, TypeError, KeyError, AttributeError) as exc:
            self.note_invalid(exc)
            return None

    def page_failed(self, exc: Exception, fetched: int) -> None:
        """A page failed after retries. With nothing fetched the run fails
        (SourceFetchError); otherwise the jobs fetched so far are kept and the
        caller checkpoints at the failed page."""
        category = (
            f"HTTP {exc.response.status_code}"
            if isinstance(exc, httpx.HTTPStatusError)
            else str(exc) if isinstance(exc, SourceFetchError) else type(exc).__name__
        )
        if not fetched:
            raise SourceFetchError(category) from exc
        self.partial_error = category
        logger.warning(
            "%s: page failed (%s); keeping %d jobs and the checkpoint",
            self.source_name,
            category,
            fetched,
        )

    def out_of_time(self) -> bool:
        import time

        return self.deadline is not None and time.monotonic() >= self.deadline

    def ext(self, ext_id: object) -> str:
        """The stored external_id for a source-local id (as _Board._job builds it)."""
        return f"{self.source_name.lower()}_{ext_id}"[:255]

    @abstractmethod
    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        """Fetch and normalize jobs into JobPostCreate objects. Raises
        SourceFetchError when the source cannot be read and SourceDisabledError when
        it is not configured; an empty list means the source answered with no jobs."""
        pass

    @staticmethod
    def repair_mojibake(text: str) -> str:
        """Undo UTF-8 text that was decoded as Latin-1/CP1252 ("MecÃ¡nico" -> "Mecánico")."""
        if not _MOJIBAKE_MARKER.search(text):
            return text
        for codec in ("cp1252", "latin-1"):
            try:
                repaired = text.encode(codec).decode("utf-8")
            except UnicodeError:
                continue
            if len(_MOJIBAKE_MARKER.findall(repaired)) < len(_MOJIBAKE_MARKER.findall(text)):
                return repaired

        # Mixed text: repair each garbled run on its own.
        def _run(m: re.Match[str]) -> str:
            chunk = m.group(0)
            for codec in ("cp1252", "latin-1"):
                try:
                    return chunk.encode(codec).decode("utf-8")
                except UnicodeError:
                    continue
            return chunk

        text = _MOJIBAKE_RUN.sub(_run, text)
        # Already-stored text where an earlier NFKC pass turned the second byte
        # of "ó"/"ò"/"ù" (³ ² ¹) into a digit: "DiagnÃ3stico".
        return text.replace("Ã3", "ó").replace("Ã2", "ò").replace("Ã1", "ù").replace("Â", "")

    @classmethod
    def clean_text(cls, text: str | None = None) -> str:
        """Repair mojibake, unescape HTML entities, strip tags and normalize whitespace."""
        if not text:
            return ""
        repaired = cls.repair_mojibake(html.unescape(cls.repair_mojibake(text)))
        clean = re.sub(r"<[^>]+>", " ", repaired)
        # NFC, not NFKC: NFKC rewrites characters such as "³" to "3", which
        # corrupts text and hides mojibake from later repair.
        normalized = unicodedata.normalize("NFC", clean)
        return " ".join(normalized.split())

    @classmethod
    def clean_rich_text(cls, text: str | None = None) -> str:
        """Like clean_text, but keeps paragraphs, headings and bullet lists as
        lines (plain text only; no markup survives). Used for descriptions."""
        if not text or not text.strip():
            return ""
        repaired = cls.repair_mojibake(text)
        if re.search(r"<[a-zA-Z/!][^>]*>", repaired):
            parser = _TextWithStructure()
            parser.feed(repaired)
            parser.close()
            body = "".join(parser.parts)
        else:
            body = html.unescape(repaired)
        return unicodedata.normalize("NFC", _tidy_lines(cls.repair_mojibake(body)))

    @staticmethod
    def normalize_job_type(value: str | None) -> str:
        """One spelling per type; anything the source doesn't state is "unspecified"."""
        # Sources send lists such as "Full-time, Permanent" or "Contract / Freelance":
        # the first recognised part wins, and a full-time part beats any contract part so a
        # salaried role is never shown as freelance work.
        parts = [p for p in re.split(r"[,/;|]+", unicodedata.normalize("NFKD", value or "").lower()) if p.strip()]
        found = [
            _JOB_TYPES[k]
            for k in (re.sub(r"[^a-z]+", "", p) for p in parts)
            if k in _JOB_TYPES
        ]
        if "full-time" in found:
            return "full-time"
        return found[0] if found else "unspecified"

    def extract_skills(self, text: str) -> list[str]:
        """Simple keyword matching for tech stack extraction."""
        common_tech = [
            "Python",
            "JavaScript",
            "TypeScript",
            "React",
            "Next.js",
            "Node.js",
            "Vue",
            "Go",
            "Golang",
            "Rust",
            "Java",
            "C++",
            "C#",
            ".NET",
            "Ruby",
            "Rails",
            "PostgreSQL",
            "MySQL",
            "MongoDB",
            "Redis",
            "Docker",
            "Kubernetes",
            "AWS",
            "GCP",
            "Azure",
            "GraphQL",
            "REST",
            "Tailwind",
            "Django",
            "FastAPI",
            "Flask",
            "PyTorch",
            "TensorFlow",
            "ML",
            "AI",
            "DevOps",
            "CI/CD",
            "Kafka",
        ]
        found = set()
        text_upper = text.upper()
        for tech in common_tech:
            letters = [c for c in tech if c.isalpha()]
            if tech in ("Go",) or (letters and all(c.isupper() for c in letters)):
                # Acronyms (and "Go") only in their own spelling: "AWs" are Swedish after-work
                # events, "the rest" is not REST, "go" is a verb. "AWS D17.1" is a welding standard.
                hits = [
                    m for m in re.finditer(rf"(?<![^\W_]){re.escape(tech)}(?![^\W_])", text)
                    if not (tech == "AWS" and re.match(r"AWS\s+[A-Z]\d", text[m.start():]))
                ]
                if hits:
                    found.add(tech)
            elif re.search(rf"\b{re.escape(tech.upper())}\b", text_upper):
                found.add(tech)
        return sorted(found)


# ── shared normalisation for storage and cross-source dedup ──────────────────

_TRACKING_PARAMS = re.compile(
    r"^(utm_[a-z]+|ref|referrer|source|src|gh_src|lever-source.*|fbclid|gclid)$", re.I
)
_NON_WORD = re.compile(r"[\W_]+", re.UNICODE)


def parse_posted_at(value: object) -> datetime | None:
    """A source's posting time as an aware UTC datetime, or None when absent or
    unparseable. Accepts epoch seconds/milliseconds, ISO 8601 and RFC 2822 (RSS)."""
    if value is None or value == "" or isinstance(value, bool):
        return None
    try:
        if isinstance(value, int | float):
            ts = float(value)
            if ts > 1e12:  # milliseconds
                ts /= 1000
            parsed = datetime.fromtimestamp(ts, tz=UTC)
        elif isinstance(value, str):
            raw = value.strip()
            if raw.isdigit():
                return parse_posted_at(int(raw))
            try:
                parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            except ValueError:
                parsed = parsedate_to_datetime(raw)
        else:
            return None
    except (ValueError, TypeError, OverflowError, OSError, IndexError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    # A date in the future (time zones, typos) is clamped to now.
    return min(parsed.astimezone(UTC), datetime.now(UTC))


def canonical_url(url: str | None) -> str | None:
    """The apply URL without tracking parameters, fragment (except a "#/" route) or trailing slash, with a
    lowercase scheme and host; non-http(s) values are dropped."""
    if not url:
        return None
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        return None
    scheme = parts.scheme.lower()
    if scheme not in {"http", "https"} or not parts.netloc:
        return None
    query = urlencode(
        [
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if not _TRACKING_PARAMS.match(k)
        ]
    )
    # A hash route ("#/detail/123") is the page itself in single-page apps: keep it.
    fragment = parts.fragment if parts.fragment.startswith(("/", "!/")) else ""
    return urlunsplit((scheme, parts.netloc.lower(), parts.path.rstrip("/") or "/", query, fragment))


def _norm(value: str | None) -> str:
    return _NON_WORD.sub("", (value or "").lower())


def dedup_key(title: str, company: str | None, location: str | None) -> str:
    """Cross-source identity of a posting: normalized title + company + location
    (case, punctuation and spacing ignored), hashed to 32 hex characters. Matches
    the SQL backfill in migration 070 for ASCII text."""
    raw = f"{_norm(title)}|{_norm(company)}|{_norm(location)}"
    return hashlib.md5(raw.encode("utf-8"), usedforsecurity=False).hexdigest()
