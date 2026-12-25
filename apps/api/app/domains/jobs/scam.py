"""Job scam score (RAP-F-046).

Explainable rules, in the style of `derive.py`: each rule that matches adds its weight and a plain
reason; the score is the sum, capped at 100. Jobs are scored when they are imported and when a member
posts or edits one. At RISK_JOB_FLAG_SCORE a flag goes to the staff review queue; at
RISK_JOB_HOLD_SCORE the job is also hidden (`risk_status = HELD`) until staff decide. Rules never
delete anything and never act on a member: staff decide (moderation_router.decide_risk_flag).

Rules:
- upfront_fee        asks applicants to pay a fee or deposit (training, registration, equipment ...)
- crypto_payment     pay or payment in crypto, gift cards or money-transfer services
- off_platform_chat  asks applicants to make contact on a messaging app (Telegram, WhatsApp ...)
- free_mail          asks applicants to write to a free personal mailbox (gmail.com ...)
- apply_domain       the apply link is on another domain than the organisation's website
- pay_too_good       pay far above the market, or "earn $500 a day" style promises

A phrase preceded by a negation in the same clause ("we never charge a training fee") does not count;
"no experience needed, just pay the training fee" still does.
"""

import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings

SCAM_RULE = "job_scam"

HELD, CLEARED, REMOVED = "HELD", "CLEARED", "REMOVED"

WEIGHTS = {
    "upfront_fee": 60,
    "crypto_payment": 60,
    "off_platform_chat": 30,
    "free_mail": 30,
    "apply_domain": 30,
    "pay_too_good": 30,
}

FREE_MAIL = frozenset(
    {
        "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "ymail.com", "hotmail.com",
        "outlook.com", "live.com", "msn.com", "aol.com", "icloud.com", "me.com", "mail.com",
        "gmx.com", "gmx.net", "gmx.de", "web.de", "yandex.com", "yandex.ru", "mail.ru",
        "protonmail.com", "proton.me", "zoho.com", "qq.com", "163.com", "126.com", "rediffmail.com",
    }
)  # fmt: skip

# Hosts of applicant-tracking systems and job boards: an apply link there is normal.
APPLY_HOSTS = frozenset(
    {
        "greenhouse.io", "lever.co", "workable.com", "ashbyhq.com", "smartrecruiters.com",
        "bamboohr.com", "recruitee.com", "teamtailor.com", "personio.de", "personio.com",
        "jobvite.com", "icims.com", "myworkdayjobs.com", "workday.com", "breezy.hr",
        "jazzhr.com", "applytojob.com", "pinpointhq.com", "homerun.co", "join.com",
        "rippling.com", "wellfound.com", "linkedin.com", "indeed.com", "remoteaiplatform.com",
    }
)  # fmt: skip

_NEGATION = re.compile(
    r"\b(no|never|not|without|don't|do not|won't|will not|zero|free of)\b[^.!?\n,;:]{0,60}$", re.I
)
_FEE = re.compile(
    r"\b(?:(?:registration|training|application|processing|onboarding|activation|placement|"
    r"background[- ]check|visa|starter[- ]kit|equipment|enrol?lment)\s+fees?"
    r"|refundable\s+deposit"
    r"|pay\s+(?:a|the|an|your)\s+(?:small\s+|one[- ]time\s+)?(?:fee|deposit)"
    r"|pay\s+for\s+(?:your\s+)?(?:own\s+)?(?:training|equipment|starter\s+kit|laptop|software\s+license))\b",
    re.I,
)
_CRYPTO = re.compile(
    r"\b(?:pa(?:y|id|yment|yments)|salary|salaries|wages?|compensat\w*|deposit|send|cash\s+out)\b"
    r"\W+(?:\w+\W+){0,5}?"
    r"(?:bitcoin|btc|usdt|tether|ethereum|crypto(?:currency|currencies)?|gift\s+cards?|"
    r"western\s+union|moneygram|cash\s+app)\b",
    re.I,
)
_CHAT = re.compile(
    r"\b(?:contact|message|text|reach|add|dm|chat|write|apply)\b\W+(?:\w+\W+){0,4}?"
    r"(?:on|via|through|at|using)\s+(?:telegram|whatsapp|signal|wechat|kik|viber|google\s+hangouts)\b"
    r"|\b(?:telegram|whatsapp)\s*(?::|@|\+\d)",
    re.I,
)
_EMAIL = re.compile(r"\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b")
_EARN = re.compile(
    r"\b(?:earn|make)\s+(?:up\s+to\s+)?[$€£]\s?\d[\d,.]*\s*k?\s*(?:per|a|an|each|/)\s*(?:day|week|hour)\b",
    re.I,
)
_MAJOR_CURRENCIES = {"USD", "EUR", "GBP", "CHF", "CAD", "AUD"}


@dataclass(frozen=True)
class ScamScore:
    score: int
    reasons: list[dict[str, Any]]  # [{"rule": ..., "weight": ..., "reason": ...}]

    def summary(self) -> str:
        return f"Scam score {self.score}: " + "; ".join(r["reason"] for r in self.reasons) + "."


def _affirmed(pattern: re.Pattern[str], text: str) -> str | None:
    """The first match not preceded (in the same sentence) by a negation."""
    for m in pattern.finditer(text):
        if not _NEGATION.search(text[max(0, m.start() - 80) : m.start()]):
            return m.group(0).strip()
    return None


def _host(url: str | None) -> str | None:
    try:
        host = urlsplit(url or "").hostname
    except ValueError:
        return None
    return host.lower().removeprefix("www.") if host else None


def _under(host: str, domains: frozenset[str] | set[str]) -> bool:
    return any(host == d or host.endswith(f".{d}") for d in domains)


def score_job(
    *,
    title: str | None,
    description: str | None,
    external_url: str | None = None,
    currency: str | None = None,
    salary_min_yearly: float | None = None,
    salary_max_yearly: float | None = None,
    company_domain: str | None = None,
) -> ScamScore:
    text = f"{title or ''}\n{description or ''}"
    reasons: list[dict[str, Any]] = []

    def add(rule: str, reason: str) -> None:
        reasons.append({"rule": rule, "weight": WEIGHTS[rule], "reason": reason})

    if hit := _affirmed(_FEE, text):
        add("upfront_fee", f"asks applicants to pay (“{hit[:60]}”)")
    if hit := _affirmed(_CRYPTO, text):
        add("crypto_payment", f"payment in crypto, gift cards or money transfer (“{hit[:60]}”)")
    if hit := _affirmed(_CHAT, text):
        add("off_platform_chat", f"asks for contact on a messaging app (“{hit[:60]}”)")
    for m in _EMAIL.finditer(text):
        domain = m.group(1).lower()
        if domain in FREE_MAIL:
            add("free_mail", f"asks applicants to write to a personal mailbox at {domain}")
            break
    host = _host(external_url)
    if (
        company_domain
        and host
        and not _under(host, {company_domain})
        and not _under(host, APPLY_HOSTS)
    ):
        add(
            "apply_domain", f"apply link on {host}, not the organisation's website {company_domain}"
        )
    yearly = salary_min_yearly or salary_max_yearly
    if (
        yearly
        and (currency or "").upper() in _MAJOR_CURRENCIES
        and yearly >= settings.RISK_JOB_PAY_YEARLY
    ):
        add("pay_too_good", f"pay of {int(yearly):,} {currency} a year is far above the market")
    elif hit := _affirmed(_EARN, text):
        add("pay_too_good", f"promises quick earnings (“{hit[:60]}”)")
    return ScamScore(min(100, sum(r["weight"] for r in reasons)), reasons)


def score_job_post(job: Any, company_domain: str | None = None) -> ScamScore:
    return score_job(
        title=job.title,
        description=job.description,
        external_url=job.external_url,
        currency=job.currency,
        salary_min_yearly=job.salary_min_yearly,
        salary_max_yearly=job.salary_max_yearly,
        company_domain=company_domain,
    )


async def _company_domains(db: AsyncSession, jobs: list[Any]) -> dict[uuid.UUID, str | None]:
    from app.domains.companies.domain_verification import website_domain
    from app.domains.companies.models import CompanyProfile

    ids = {j.company_id for j in jobs if j.company_id}
    if not ids:
        return {}
    rows = (await db.scalars(select(CompanyProfile).where(CompanyProfile.id.in_(ids)))).all()
    return {c.id: website_domain(c) for c in rows}


async def screen_jobs(db: AsyncSession, jobs: list[Any], now: datetime | None = None) -> int:
    """Score `jobs`, store the score and reasons, flag and hold as the thresholds say. A job staff
    already cleared or removed keeps that decision unless its score rises to a hold again. Returns the
    number of jobs held. The caller commits."""
    from app.domains.admin.models import RiskFlag

    if not settings.JOB_SCAM_SCREENING or not jobs:
        return 0
    now = now or datetime.now(UTC)
    domains = await _company_domains(db, jobs)
    held = 0
    for job in jobs:
        result = score_job_post(job, domains.get(job.company_id) if job.company_id else None)
        previous = job.risk_score
        job.risk_score = result.score
        job.risk_reasons = result.reasons or None
        if result.score < settings.RISK_JOB_FLAG_SCORE:
            continue
        if job.risk_status == CLEARED and previous is not None and result.score <= previous:
            continue  # staff already looked at this (or a riskier) version
        hold = result.score >= settings.RISK_JOB_HOLD_SCORE and job.risk_status != REMOVED
        if hold:
            job.risk_status = HELD
            job.is_active = False
            held += 1
        # One open flag per job; a job re-held after staff cleared it gets a new one.
        open_flag = await db.scalar(
            select(RiskFlag).where(
                RiskFlag.target_type == "JOB",
                RiskFlag.target_id == str(job.id),
                RiskFlag.rule == SCAM_RULE,
                RiskFlag.status == "OPEN",
            )
        )
        if open_flag is not None:
            open_flag.reason, open_flag.score = result.summary(), result.score
        elif hold or job.risk_status is None:
            db.add(
                RiskFlag(
                    target_type="JOB",
                    target_id=str(job.id),
                    rule=SCAM_RULE,
                    reason=result.summary() + (" Hidden until reviewed." if hold else ""),
                    score=result.score,
                    created_at=now,
                )
            )
    await db.flush()
    return held


async def screen_job_ids(db: AsyncSession, job_ids: list[uuid.UUID]) -> set[uuid.UUID]:
    """Screen newly imported jobs by id (in chunks); returns the ids held. Commits."""
    from app.domains.jobs.models import JobPost

    held: set[uuid.UUID] = set()
    for start in range(0, len(job_ids), 500):
        chunk = job_ids[start : start + 500]
        jobs = list((await db.scalars(select(JobPost).where(JobPost.id.in_(chunk)))).all())
        await screen_jobs(db, jobs)
        held |= {j.id for j in jobs if j.risk_status == HELD}
        await db.commit()
    return held
