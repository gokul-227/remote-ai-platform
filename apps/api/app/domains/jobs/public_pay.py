"""Comparable, explicitly denominated pay for public search and salary tools."""

import math
import re
from statistics import median

from app.domains.jobs.derive import MAX_YEARLY_SALARY, MIN_YEARLY_SALARY, SALARY_PERIODS

MIN_PUBLIC_PAY_SAMPLE = 5
_ALIASES = {
    "yearly": "year", "annual": "year", "annually": "year", "monthly": "month",
    "hourly": "hour", "daily": "day", "weekly": "week",
}


def quote(
    lo: float | None, hi: float | None, currency: str | None, period: str | None,
) -> tuple[str, str, float] | None:
    code = (currency or "").strip().upper()
    unit = (period or "").strip().lower()
    unit = _ALIASES.get(unit, unit)
    if unit not in SALARY_PERIODS or not re.fullmatch("[A-Z]{3}", code):
        return None
    bounds = [float(v) for v in (lo, hi) if v is not None]
    if not bounds or not all(math.isfinite(v) and v > 0 for v in bounds) or bounds[0] > bounds[-1]:
        return None
    if unit == "year" and any(v < MIN_YEARLY_SALARY or v > MAX_YEARLY_SALARY for v in bounds):
        return None
    return code, unit, median(bounds)
