"""Comparable, explicitly denominated pay for public search and salary tools."""

import math
import re
from statistics import median

from app.domains.jobs.derive import SALARY_PERIODS, plausible_pay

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
    # Published medians use narrow ranges only: a wide one says little about typical pay.
    if not plausible_pay(lo, hi, code, unit) or bounds[-1] > bounds[0] * 4:
        return None
    return code, unit, median(bounds)
