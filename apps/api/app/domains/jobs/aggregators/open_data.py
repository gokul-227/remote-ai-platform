"""National open-data job files (public employment services with a reuse licence).

- UPCR: Czech Labour Office (Úřad práce ČR) vacancies, published by the Ministry
  of Labour (MPSV) as open data: one daily JSON file (gzip) of every vacancy
  shown on the public job portal. Dataset:
  https://data.mpsv.cz/web/data/volna-mista-za-celou-cr; terms of use
  (https://data.mpsv.cz/web/data/podminky-uziti, read 2027-01-01): the file holds
  no copyright work, is not a protected database, carries no database right and
  holds no personal data, so it may be reused freely. We still credit the source
  ("Source: MPSV / Úřad práce ČR") and link every listing to its page on the
  official portal (up.gov.cz). robots.txt of data.mpsv.cz allows all agents.

  The file is ~17 MB compressed (~170 MB JSON, ~37k vacancies, Jan 2027), so it
  is streamed: decompressed and decoded one vacancy at a time, never held whole.
  A run asks with If-None-Match; an unchanged file (304) costs one request. A run
  reads at most UPCR_MAX_JOBS_PER_RUN vacancies and checkpoints its position in
  the file (same ETag); a file read to the end completes a sweep, which expires
  vacancies no longer listed.

  Privacy: the file names a contact person (name, e-mail, phone) for many
  vacancies. We never read those fields, and e-mail addresses and phone numbers
  inside the free-text description are removed before storage.
  Remote: the file has no remote field. A vacancy counts as remote only when its
  own text says the work is fully remote (e.g. "100% home office", "plně na
  dálku"); "možnost home office" marks it hybrid.
"""

from __future__ import annotations

import json
import re
import zlib
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

import httpx

from app.core.config import settings
from app.domains.jobs.aggregators import robots
from app.domains.jobs.aggregators.base import SourceDisabledError, SourceFetchError
from app.domains.jobs.aggregators.public_boards import _Board
from app.domains.jobs.schemas import JobPostCreate

# Region codes (RÚIAN) -> names, from https://data.mpsv.cz/od/soubory/ciselniky/kraje.json.
CZ_REGIONS = {
    "19": "Praha",
    "27": "Středočeský kraj",
    "35": "Jihočeský kraj",
    "43": "Plzeňský kraj",
    "51": "Karlovarský kraj",
    "60": "Ústecký kraj",
    "78": "Liberecký kraj",
    "86": "Královéhradecký kraj",
    "94": "Pardubický kraj",
    "108": "Kraj Vysočina",
    "116": "Jihomoravský kraj",
    "124": "Olomoucký kraj",
    "132": "Moravskoslezský kraj",
    "141": "Zlínský kraj",
}
CZ_CONTRACTS = {
    "plny": "full-time",
    "zkraceny": "part-time",
    "sluzebni": "full-time",
    # Agreements to perform work (DPP/DPČ): short, hourly engagements.
    "dpp": "temporary",
    "dpc": "part-time",
}
_FULLY_REMOTE = re.compile(
    r"100\s*%\s*(?:home[\s-]?office|z domova|na dálku|remote)"
    r"|(?:plně|zcela|výhradně|pouze|jen)\s+(?:na dálku|z domova|remote|v režimu home[\s-]?office)"
    r"|(?:fully|full|100%)\s+remote|práce na dálku z (?:celé|libovolného)",
    re.I,
)
_HYBRID = re.compile(r"home[\s-]?office|z domova|na dálku", re.I)
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_PHONE = re.compile(r"(?<!\d)(?:\+?\d[\d ]{7,15}\d)(?!\d)")


# A line with any of these holds contact details (often a person's name beside them).
_CONTACT_LINE = re.compile(
    r"@|e-?mail|\btel\b|telefon|mobil|kontakt|volejte|pište|hlaste se|zasílejte|zašlete"
    r"|\+\s?4\d{2}|\bpan[íi]?\b|\bp\.\s|whats ?app|viber|messenger",
    re.I,
)


def scrub_contacts(text: str) -> str:
    """Drop lines with contact details (contact people: names, e-mail, phone), then
    remove any e-mail address or phone number left in the rest."""
    kept = [line for line in re.split(r"\r?\n", text) if not _CONTACT_LINE.search(line)]
    return _PHONE.sub("", _EMAIL.sub("", "\n".join(kept))).strip()


class JsonArrayReader:
    """Objects of the array ``{"<key>": [ ... ]}`` decoded as text arrives, so a
    large file is never held whole (the buffer holds about one record)."""

    def __init__(self, key: str) -> None:
        self._start = re.compile('"' + re.escape(key) + r'"\s*:\s*\[')
        self._key = key
        self._decoder = json.JSONDecoder()
        self._buf = ""
        self._started = False
        self.finished = False

    def feed(self, text: str) -> list[dict[str, Any]]:
        if self.finished:
            return []
        self._buf += text
        if not self._started:
            m = self._start.search(self._buf)
            if not m:
                # Keep only a tail long enough to hold the opening marker.
                self._buf = self._buf[-(len(self._key) + 64):]
                return []
            self._buf = self._buf[m.end():]
            self._started = True
        out: list[dict[str, Any]] = []
        while True:
            rest = self._buf.lstrip(" \t\r\n,")
            if rest.startswith("]"):
                self.finished = True
                self._buf = ""
                return out
            try:
                obj, end = self._decoder.raw_decode(rest)
            except json.JSONDecodeError:
                self._buf = rest  # an incomplete record: wait for more text
                return out
            self._buf = rest[end:]
            if isinstance(obj, dict):
                out.append(obj)

    def close(self) -> None:
        if not self._started:
            raise SourceFetchError(f"payload missing '{self._key}'")
        if not self.finished:
            raise SourceFetchError("truncated JSON")


async def _gunzip_text(response: httpx.Response) -> AsyncIterator[str]:
    """Decompressed UTF-8 text of a gzip body, chunk by chunk."""
    inflate = zlib.decompressobj(16 + zlib.MAX_WBITS)
    import codecs

    text = codecs.getincrementaldecoder("utf-8")()
    async for raw in response.aiter_raw(64 * 1024):
        yield text.decode(inflate.decompress(raw))
    yield text.decode(inflate.flush(), final=True)


class CzechLabourOfficeAggregator(_Board):
    """Úřad práce ČR open data (see module docstring)."""

    source_name = "UPCR"
    url = "https://data.mpsv.cz/od/soubory/volna-mista/volna-mista.json.gz"
    detail = "https://up.gov.cz/volna-mista-v-cr#/volna-mista-detail/{id}"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        if not settings.UPCR_ENABLED:
            raise SourceDisabledError("UPCR_ENABLED is false")
        cap = max(1, min(limit, settings.UPCR_MAX_JOBS_PER_RUN))
        resume_etag = self.cursor.get("etag")
        skip = int(self.cursor.get("skip") or 0) if resume_etag else 0
        headers = {"Accept-Encoding": "identity"}
        done_etag = self.cursor.get("done_etag")
        if done_etag and not resume_etag:
            headers["If-None-Match"] = str(done_etag)
        out: list[JobPostCreate] = []
        now = datetime.now(UTC)
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(60.0),
            follow_redirects=True,
            event_hooks={"response": [robots.check_redirect]},
            headers={"User-Agent": robots.user_agent()},
        ) as client:
            if not await robots.allowed(client, self.url):
                raise SourceDisabledError("robots.txt disallows the MPSV open-data file")
            try:
                async with client.stream("GET", self.url, headers=headers) as r:
                    if r.status_code == 304:
                        self.next_cursor = dict(self.cursor)
                        return []
                    r.raise_for_status()
                    etag = r.headers.get("etag") or r.headers.get("last-modified") or ""
                    if etag != resume_etag:
                        # A new daily file: start it from the first vacancy.
                        skip, started = 0, now.isoformat()
                    else:
                        started = str(self.cursor.get("sweep_started") or now.isoformat())
                    position, finished = await self._read(r, skip, cap, out)
            except (SourceFetchError, SourceDisabledError):
                raise
            except Exception as exc:
                if not out:
                    raise SourceFetchError(type(exc).__name__) from exc
                self.page_failed(exc, len(out))
                self.next_cursor = dict(self.cursor)
                return out
        if finished:
            self.next_cursor = {"done_etag": etag}
            self.sweep_started = datetime.fromisoformat(started)
        else:
            self.next_cursor = {"etag": etag, "skip": position, "sweep_started": started}
        return out

    async def _read(
        self, response: httpx.Response, skip: int, cap: int, out: list[JobPostCreate]
    ) -> tuple[int, bool]:
        """Parse vacancies after `skip` into `out` until the cap or the time budget.
        Returns (position in the file, whether the file was read to its end)."""
        reader = JsonArrayReader("polozky")
        position = 0
        async for text in _gunzip_text(response):
            for item in reader.feed(text):
                if position >= skip and (len(out) >= cap or self.out_of_time()):
                    # Stop before this record (checked here, not after the last one
                    # read, so a cap that ends exactly at the file's end completes it).
                    return position, False
                position += 1
                if position <= skip:
                    continue
                job = self.safe_parse(self._from, item)
                if job:
                    out.append(job)
            if reader.finished:
                break
        reader.close()
        return position, True

    def _from(self, it: dict[str, Any]) -> JobPostCreate | None:
        employer = (it.get("zamestnavatel") or {}).get("nazev")
        portal_id = it.get("portalId")
        publish = str((it.get("zverejnovat") or {}).get("id") or "")
        if not employer or not portal_id or publish.endswith("/anosp"):
            return None  # anonymous vacancy: no employer and no public page
        title = (it.get("pozadovanaProfese") or {}).get("cs") or ""
        text = scrub_contacts((it.get("upresnujiciInformace") or {}).get("cs") or "")
        place = it.get("mistoVykonuPrace") or {}
        sites = place.get("pracoviste") or []
        address = (sites[0].get("adresa") if sites and isinstance(sites[0], dict) else None) or {}
        region_code = str((address.get("kraj") or {}).get("id") or "").rsplit("/", 1)[-1]
        region = CZ_REGIONS.get(region_code)
        location = f"{region}, Czech Republic" if region else "Czech Republic"
        if str((place.get("typMistaVykonuPrace") or {}).get("id") or "").endswith("/celaCR"):
            # Work at changing places in the country (fitters, drivers): not remote.
            location = "Various locations, Czech Republic"
        remote = True if _FULLY_REMOTE.search(f"{title}\n{text}") else None
        workplace = "remote" if remote else ("hybrid" if _HYBRID.search(text) else None)
        contracts = [
            str(c.get("id") or "").rsplit("/", 1)[-1]
            for c in it.get("pracovnePravniVztahy") or []
            if isinstance(c, dict)
        ]
        job_type = next((CZ_CONTRACTS[c] for c in contracts if c in CZ_CONTRACTS), None)
        period = "hour" if str((it.get("typMzdy") or {}).get("id") or "").endswith("/hod") else "month"
        low, high = it.get("mesicniMzdaOd"), it.get("mesicniMzdaDo")
        description = text or title
        return self._job(
            ext_id=str(portal_id),
            title=title,
            company=employer,
            url=self.detail.format(id=portal_id),
            description=f"{description}\n\nSource: MPSV / Úřad práce ČR (open data).",
            location=location,
            job_type=job_type,
            remote=remote,
            workplace=workplace,
            period=period,
            salary=(
                float(low) if isinstance(low, int | float) and low > 0 else None,
                float(high) if isinstance(high, int | float) and high > 0 else None,
                "CZK",
            ),
            posted_at=it.get("datumVlozeni"),
            country_code="CZ",
        )


OPEN_DATA_AGGREGATORS = (CzechLabourOfficeAggregator,)
