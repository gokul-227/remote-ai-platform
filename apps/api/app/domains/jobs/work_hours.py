"""Working-hours pages: remote jobs on one region's hours that are open to people
in another country ("European hours, open to people in India").

A job matches a pair when
- its stored UTC band lies inside the hours window (`tz_min >= lo and tz_max <= hi`), and
- it is open to the country: located there, in that country's region, or worldwide.

Every pair is chosen so that the country's own band and its region's band fall
outside the window. A job then only matches when the posting itself names the
hours (for example "CET", "UTC+1"): a band guessed from the location never does.
tests/test_work_hours.py checks this for every pair, and the web copy
(apps/web/src/lib/workHours.ts) must list the same values.
"""

from typing import Any

from sqlalchemy import and_, or_

from app.domains.jobs.derive import _REGION_TZ, COUNTRIES
from app.domains.jobs.models import JobPost

# slug -> (lowest, highest) whole-hour UTC offset a job's band may use.
HOURS: dict[str, tuple[int, int]] = {
    "europe": (-1, 3),
    "north-america": (-10, -4),
}

# (hours, ISO country, URL slug) pairs with a public page: /remote-jobs/hours/<hours>/<slug>.
PAIRS: tuple[tuple[str, str, str], ...] = (
    ("europe", "IN", "india"),
    ("europe", "PK", "pakistan"),
    ("europe", "PH", "philippines"),
    ("europe", "BR", "brazil"),
    ("europe", "AR", "argentina"),
    ("europe", "MX", "mexico"),
    ("north-america", "IN", "india"),
    ("north-america", "PH", "philippines"),
    ("north-america", "AR", "argentina"),
)
VISA_PATH = "/remote-jobs/visa-sponsorship"


def pair_path(hours: str, slug: str) -> str:
    return f"/remote-jobs/hours/{hours}/{slug}"


def inside(band: tuple[int, int] | None, hours: str) -> bool:
    lo, hi = HOURS[hours]
    return band is not None and band[0] >= lo and band[1] <= hi


def guessed_bands(country: str) -> list[tuple[int, int]]:
    """The bands derive.timezone_band falls back to for a job in this country."""
    region, band = COUNTRIES[country]
    return [band, *([_REGION_TZ[region]] if region in _REGION_TZ else [])]


def hours_clause(hours: str) -> Any:
    lo, hi = HOURS[hours]
    return and_(JobPost.tz_min.is_not(None), JobPost.tz_min >= lo, JobPost.tz_max <= hi)


def open_to_clause(country: str) -> Any:
    code = country.upper()
    region = COUNTRIES[code][0]
    return or_(
        JobPost.country_code == code,
        JobPost.region == "worldwide",
        and_(JobPost.region == region, JobPost.country_code.is_(None)),
    )
