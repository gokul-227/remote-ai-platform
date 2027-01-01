"""National open-data job files (public employment services with a reuse licence).

TAIWANJOBS: see TaiwanJobsAggregator.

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
from app.domains.jobs.aggregators.base import (
    SourceDisabledError,
    SourceFetchError,
    request_with_retry,
)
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


def scrub_contacts(text: str, contact_line: re.Pattern[str] = _CONTACT_LINE) -> str:
    """Drop lines with contact details (contact people: names, e-mail, phone), then
    remove any e-mail address or phone number left in the rest."""
    kept = [line for line in re.split(r"\r?\n", text) if not contact_line.search(line)]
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


# Taiwan 3-digit postcodes: Chunghwa Post open data (data.gov.tw dataset 25489,
# Open Government Data License v1), 368 codes.
TW_POSTCODES = """
    100 103 104 105 106 108 110 111 112 114 115 116 200 201 202 203 204 205 206
    207 208 209 210 211 212 220 221 222 223 224 226 227 228 231 232 233 234 235 236 237
    238 239 241 242 243 244 247 248 249 251 252 253 260 261 262 263 264 265 266 267 268
    269 270 272 290 300 302 303 304 305 306 307 308 310 311 312 313 314 315 320 324 325
    326 327 328 330 333 334 335 336 337 338 350 351 352 353 354 356 357 358 360 361 362
    363 364 365 366 367 368 369 400 401 402 403 404 406 407 408 411 412 413 414 420 421
    422 423 424 426 427 428 429 432 433 434 435 436 437 438 439 500 502 503 504 505 506
    507 508 509 510 511 512 513 514 515 516 520 521 522 523 524 525 526 527 528 530 540
    541 542 544 545 546 551 552 553 555 556 557 558 600 602 603 604 605 606 607 608 611
    612 613 614 615 616 621 622 623 624 625 630 631 632 633 634 635 636 637 638 640 643
    646 647 648 649 651 652 653 654 655 700 701 702 704 708 709 710 711 712 713 714 715
    716 717 718 719 720 721 722 723 724 725 726 727 730 731 732 733 734 735 736 737 741
    742 743 744 745 800 801 802 803 804 805 806 807 811 812 813 814 815 817 819 820 821
    822 823 824 825 826 827 828 829 830 831 832 833 840 842 843 844 845 846 847 848 849
    851 852 880 881 882 883 884 885 890 891 892 893 894 896 900 901 902 903 904 905 906
    907 908 909 911 912 913 920 921 922 923 924 925 926 927 928 929 931 932 940 941 942
    943 944 945 946 947 950 951 952 953 954 955 956 957 958 959 961 962 963 964 965 966
    970 971 972 973 974 975 976 977 978 979 981 982 983
""".split()
TW_PAY = {"月薪": "month", "時薪": "hour", "日薪": "day", "年薪": "year", "週薪": "week"}
TW_TYPES = {"全職": "full-time", "兼職": "part-time", "短期": "temporary", "工讀": "part-time"}
_TW_FULLY_REMOTE = re.compile(
    r"(?:完全|全程|全部|100\s*%\s*)(?:遠距|遠端|居家)|全遠距|無需進(?:辦公室|公司)|不需進(?:辦公室|公司)"
    r"|fully remote|100% remote",
    re.I,
)
_TW_HYBRID = re.compile(r"遠距|遠端|居家辦公|在家工作|work from home|\bwfh\b|hybrid", re.I)
_TW_CONTACT_LINE = re.compile(
    r"@|e-?mail|電話|手機|聯絡|聯繫|連絡|洽詢|\bline\b|tel|傳真|先生|小姐", re.I
)


def _tw_fields(data: Any) -> dict[str, str]:
    """One <Data> record as {"OCCU_DESC": "...", ...}: tag names carry a Chinese
    label in full-width brackets ("OCCU_DESC（職務名稱）"), which is dropped."""
    out: dict[str, str] = {}
    for child in data:
        if isinstance(child.tag, str):
            out[child.tag.split("（", 1)[0].strip()] = (child.text or "").strip()
    return out


def _tw_date(value: str) -> str | None:
    return f"{value[:4]}-{value[4:6]}-{value[6:8]}T00:00:00+08:00" if re.fullmatch(r"\d{8}", value or "") else None


class TaiwanJobsAggregator(_Board):
    """Taiwan Jobs (台灣就業通), Workforce Development Agency, Ministry of Labor:
    open vacancies of the public job bank, data.gov.tw dataset 44062
    (https://data.gov.tw/dataset/44062, read 2027-01-01): free, Open Government
    Data License v1 (commercial reuse allowed with attribution). Credit on every
    listing: "Source: Workforce Development Agency, Ministry of Labor – Taiwan
    Jobs". No robots.txt on the host. The web service answers up to 1,000
    vacancies per query, so a sweep reads one 3-digit postcode per request
    (368 codes, a few runs), checkpointing the codes still to read; a finished
    sweep expires vacancies no longer listed. A postcode with more than 1,000
    vacancies is read up to the service's cap. The record has no posting date;
    its last-update date (TRANDATE) is used. Contact lines (names, phones) are
    removed from the description. Remote only when the text says fully remote
    (e.g. "完全遠距"); other remote wording marks it hybrid."""

    source_name = "TAIWANJOBS"
    url = "https://free.taiwanjobs.gov.tw/webservice_taipei/Webservice.ashx"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        if not settings.TAIWANJOBS_ENABLED:
            raise SourceDisabledError("TAIWANJOBS_ENABLED is false")
        import asyncio

        from app.domains.jobs.aggregators.more_ats import _xml

        queue = [z for z in self.cursor.get("queue") or [] if z in TW_POSTCODES]
        started = str(self.cursor.get("sweep_started") or datetime.now(UTC).isoformat())
        if not queue:
            queue, started = list(TW_POSTCODES), datetime.now(UTC).isoformat()
        out: list[JobPostCreate] = []
        seen: set[str] = set()
        requests = 0
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(60.0),
            follow_redirects=True,
            event_hooks={"response": [robots.check_redirect]},
            headers={"User-Agent": robots.user_agent()},
        ) as client:
            if not await robots.allowed(client, self.url):
                raise SourceDisabledError("robots.txt disallows the Taiwan Jobs web service")
            cap = max(1, min(limit, settings.TAIWANJOBS_MAX_JOBS_PER_RUN))
            while queue and requests < settings.TAIWANJOBS_MAX_REQUESTS_PER_RUN:
                # Checked before each postcode, so one is never cut in half (a run may
                # end up to 1,000 vacancies over the cap).
                if len(out) >= cap or self.out_of_time():
                    break
                if requests:
                    await asyncio.sleep(settings.TAIWANJOBS_REQUEST_INTERVAL_SECONDS)
                try:
                    r = await request_with_retry(
                        client, "GET", self.url, params={"zipno": queue[0], "count": 1000}
                    )
                    requests += 1
                    r.raise_for_status()
                    root = _xml(r.content)
                    if root.tag != "DataList":
                        raise SourceFetchError("payload is not a Taiwan Jobs list")
                except Exception as exc:
                    self.page_failed(exc, len(out))  # keeps the queue at this postcode
                    break
                for data in root.iter("Data"):
                    fields = _tw_fields(data)
                    job = self.safe_parse(self._from, fields)
                    if job and job.external_id and job.external_id not in seen:
                        seen.add(job.external_id)
                        out.append(job)
                queue.pop(0)
        if queue:
            self.next_cursor = {"queue": queue, "sweep_started": started}
        else:
            self.next_cursor = {}
            if not self.partial_error:
                self.sweep_started = datetime.fromisoformat(started)
        return out

    def _from(self, f: dict[str, str]) -> JobPostCreate | None:
        url = f.get("URL_QUERY") or ""
        hire = re.search(r"HIRE_ID=(\d+)", url)
        if not hire or not f.get("COMPNAME") or not url.startswith("https://"):
            return None
        stop = f.get("STOP_DATE") or ""
        if re.fullmatch(r"\d{8}", stop) and stop < datetime.now(UTC).strftime("%Y%m%d"):
            return None  # applications closed
        title = f.get("OCCU_DESC") or ""
        text = scrub_contacts(f.get("JOB_DETAIL") or "", _TW_CONTACT_LINE)
        remote = True if _TW_FULLY_REMOTE.search(f"{title}\n{text}") else None
        workplace = "remote" if remote else ("hybrid" if _TW_HYBRID.search(f"{title}\n{text}") else None)
        facts = [
            f"{label}: {f[key]}"
            for key, label in (
                ("WKTIME", "Working hours"),
                ("EXPERIENCE", "Experience"),
                ("EDGRDESC", "Minimum education"),
                ("JOB_PERSON", "Openings"),
            )
            if f.get(key)
        ]

        def pay(value: str | None) -> float | None:
            try:
                amount = float(value or 0)
            except ValueError:
                return None
            return amount if amount > 0 else None

        city = f.get("CITYNAME") or ""
        return self._job(
            ext_id=hire.group(1),
            title=title,
            company=f.get("COMPNAME") or "",
            url=url,
            description="\n\n".join(
                x
                for x in (
                    text,
                    "\n".join(facts),
                    "Source: Workforce Development Agency, Ministry of Labor – Taiwan Jobs (open data).",
                )
                if x
            ),
            location=f"{city}, Taiwan" if city else "Taiwan",
            job_type=TW_TYPES.get(f.get("WK_TYPE") or ""),
            remote=remote,
            workplace=workplace,
            period=TW_PAY.get(f.get("SALARYCD") or ""),
            salary=(pay(f.get("NT_L")), pay(f.get("NT_U")), "TWD")
            if f.get("SALARYCD") in TW_PAY
            else (None, None, None),
            tags=[f.get("CJOB_NAME1") or "", f.get("CJOB_NAME2") or ""],
            posted_at=_tw_date(f.get("TRANDATE") or ""),
            city=city or None,
            country_code="TW",
        )


OPEN_DATA_AGGREGATORS = (CzechLabourOfficeAggregator, TaiwanJobsAggregator)
