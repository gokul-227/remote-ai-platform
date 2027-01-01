"""Company domain verification (RAP-F-047).

An organisation's owner or admin proves control of the domain of the organisation's website, either
by publishing a DNS TXT record (`_rap-verify.<domain>` = `rap-verify=<value>`) or by opening a
single-use link emailed to an address at that domain. The page then shows "Domain verified" with the
domain: it claims control of that domain only, nothing about the organisation itself, and it shows only
while the website is still on that domain. Free-mail and shared-hosting domains cannot be verified.

    GET    /companies/me/verify-domain          status and the pending check
    POST   /companies/me/verify-domain          start a DNS or email check
    POST   /companies/me/verify-domain/check    look the DNS record up now
    POST   /companies/verify-domain/confirm     open the emailed link (token)
    DELETE /companies/me/verify-domain          remove the verification
"""

import asyncio
import hashlib
import logging
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Literal
from urllib.parse import urlsplit

from disposable_email_domains import blocklist
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limiter import check_bucket
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.companies.access import resolve_company_for, role_in
from app.domains.companies.models import CompanyDomainCheck, CompanyProfile
from app.services.email.outbox import email_enabled, enqueue_email, render_email

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/companies", tags=["Company Profiles"])

MANAGERS = frozenset({"owner", "admin"})
RECORD_PREFIX = "_rap-verify"
VALUE_PREFIX = "rap-verify="
DNS_TTL = timedelta(days=7)
EMAIL_TTL = timedelta(minutes=15)
MAX_CHECKS_PER_DAY = 5
DNS_TIMEOUT_SECONDS = 5.0

# Anyone can get an address or a site on these: they prove nothing about an organisation.
SHARED_DOMAINS = frozenset(
    {
        "mailinator.com", "yopmail.com", "guerrillamail.com", "guerrillamail.net", "tempmail.com",
        "10minutemail.com", "trashmail.com", "temp-mail.org", "dispostable.com", "getnada.com",
        "sharklasers.com", "maildrop.cc", "throwawaymail.com", "guerrillamail.org", "moakt.com",
        "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "outlook.com", "hotmail.com",
        "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me",
        "protonmail.com", "pm.me", "gmx.com", "gmx.net", "gmx.de", "mail.com", "yandex.com",
        "yandex.ru", "zoho.com", "fastmail.com", "hey.com", "tutanota.com", "tuta.io", "qq.com",
        "163.com", "126.com", "web.de", "mail.ru", "orange.fr", "free.fr", "libero.it",
        "github.io", "gitlab.io", "vercel.app", "netlify.app", "herokuapp.com", "pages.dev",
        "wordpress.com", "blogspot.com", "wixsite.com", "squarespace.com", "notion.site",
        "carrd.co", "webflow.io", "github.com", "linkedin.com", "facebook.com", "medium.com",
        "substack.com", "remoteaiplatform.com",
    }
)  # fmt: skip
_LABEL = re.compile(r"^(?!-)[a-z0-9-]{1,63}(?<!-)$")


def normalise_domain(raw: str) -> str | None:
    """`https://www.Example.com/jobs` -> `example.com`; None when it is not a public domain name."""
    text = (raw or "").strip().lower()
    if not text:
        return None
    try:
        host = urlsplit(text if "//" in text else f"//{text}").hostname or ""
    except ValueError:
        return None
    host = host.rstrip(".").removeprefix("www.")
    try:
        host = host.encode("idna").decode("ascii")
    except UnicodeError:
        return None
    labels = host.split(".")
    if len(labels) < 2 or len(host) > 253 or not all(_LABEL.match(label) for label in labels):
        return None
    if labels[-1].isdigit():  # an IP address, not a domain
        return None
    return host


def is_shared(domain: str) -> bool:
    labels = domain.lower().split(".")
    for start in range(len(labels) - 1):
        suffix = ".".join(labels[start:])
        if suffix in SHARED_DOMAINS or suffix in blocklist:
            return True
    return False


def website_domain(company: CompanyProfile) -> str | None:
    return normalise_domain(company.website or "")


# A DNS record or file is looked up again every month by itself (recheck_domains), with two weeks to put a lost
# one back. A mailbox can't be checked again without asking, so that proof lasts a year.
RECHECK_AFTER = timedelta(days=30)
PUBLISHED_PROOF_TTL = timedelta(days=44)
PROOF_TTL = timedelta(days=365)


def proof_ttl(method: str | None) -> timedelta:
    return PUBLISHED_PROOF_TTL if method in {"dns", "file"} else PROOF_TTL


def fresh(when: datetime | None, method: str | None = None) -> bool:
    if when is None:
        return False
    if when.tzinfo is None:
        when = when.replace(tzinfo=UTC)
    return timedelta(0) <= datetime.now(UTC) - when < proof_ttl(method)


def badge_domain(company: CompanyProfile) -> str | None:
    """The verified domain, while it is still the website's domain (or a parent of it)."""
    verified, site = company.verified_domain, website_domain(company)
    if not verified or not site or not fresh(company.domain_verified_at, company.domain_method):
        return None
    return verified if site == verified or site.endswith(f".{verified}") else None


async def lookup_txt(name: str) -> list[str]:
    """TXT strings at `name` from public DNS; [] when there are none or DNS does not answer."""
    import dns.asyncresolver
    import dns.exception

    try:
        answer = await asyncio.wait_for(
            dns.asyncresolver.resolve(name, "TXT", lifetime=DNS_TIMEOUT_SECONDS),
            DNS_TIMEOUT_SECONDS + 1,
        )
    except (dns.exception.DNSException, TimeoutError):
        return []
    return [b"".join(r.strings).decode("utf-8", "replace") for r in answer]


def email_available() -> bool:
    """Email delivery is set up and links can point at the app."""
    return email_enabled() and bool(settings.FRONTEND_URL)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class StartCheck(BaseModel):
    method: Literal["dns", "email", "file"]
    # Email method: the local part of an address at the website's domain (e.g. "admin").
    email_name: str | None = Field(default=None, max_length=64)


class PendingCheck(BaseModel):
    method: str
    domain: str
    record_name: str | None = None
    record_value: str | None = None
    email: str | None = None
    expires_at: datetime


class DomainStatus(BaseModel):
    website_domain: str | None
    domain_method: str | None = None
    verified_domain: str | None  # shown on the page ("Domain verified")
    domain_verified_at: datetime | None
    pending: PendingCheck | None
    email_available: bool  # false until email delivery is set up on this server


class ConfirmIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)


async def _managed(db: AsyncSession, user: User) -> CompanyProfile:
    company = await resolve_company_for(db, user, MANAGERS)
    if company is None or await role_in(db, company, user.id) not in MANAGERS:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Only the organization's owner or an admin can verify its domain.",
        )
    return company


async def _pending(db: AsyncSession, company: CompanyProfile) -> CompanyDomainCheck | None:
    return await db.scalar(
        select(CompanyDomainCheck)
        .where(
            CompanyDomainCheck.company_id == company.id,
            CompanyDomainCheck.used_at.is_(None),
            CompanyDomainCheck.expires_at > datetime.now(UTC),
        )
        .order_by(CompanyDomainCheck.created_at.desc())
        .limit(1)
    )


def _status(company: CompanyProfile, check: CompanyDomainCheck | None) -> DomainStatus:
    pending = None
    if check is not None:
        pending = PendingCheck(
            method=check.method,
            domain=check.domain,
            record_name=f"{RECORD_PREFIX}.{check.domain}" if check.method == "dns" else None,
            record_value=f"{VALUE_PREFIX}{check.dns_value}" if check.method in {"dns", "file"} else None,
            email=check.email,
            expires_at=check.expires_at,
        )
    return DomainStatus(
        website_domain=website_domain(company),
        domain_method=company.domain_method if badge_domain(company) else None,
        verified_domain=badge_domain(company),
        domain_verified_at=company.domain_verified_at if badge_domain(company) else None,
        pending=pending,
        email_available=email_available(),
    )


async def _verify(
    db: AsyncSession, user: User, company: CompanyProfile, check: CompanyDomainCheck
) -> None:
    await db.refresh(company, with_for_update=True)
    await db.refresh(check, with_for_update=True)
    if website_domain(company) != check.domain or is_shared(check.domain):
        raise HTTPException(409, "Check the website and start again.")
    if check.used_at or check.expires_at.replace(tzinfo=UTC) <= datetime.now(UTC):
        raise HTTPException(409, "Start a new check.")
    if db.get_bind().dialect.name == "postgresql":
        await db.execute(select(func.pg_advisory_xact_lock(func.hashtext(check.domain))))
    others = await db.scalars(select(CompanyProfile).where(
        CompanyProfile.id != company.id, CompanyProfile.verified_domain == check.domain
    ))
    existing = next((c.id for c in others if badge_domain(c)), None)
    if existing:
        check.method = "join"
        check.token_hash = check.email = check.dns_value = None
        check.created_by = user.id
        check.expires_at = datetime.now(UTC) + timedelta(minutes=15)
        await record_audit_event(db, "company.join.offered", "company", str(existing),
                                 user.id, "MEMBER", {})
        return
    company.domain_method = check.method
    await record_audit_event(db, "company.domain.confirmed", "company", str(company.id),
                             user.id, "MEMBER", {"method": check.method})
    now = datetime.now(UTC)
    check.used_at = now
    company.verified_domain = check.domain
    company.domain_verified_at = now


@router.get("/me/verify-domain", response_model=DomainStatus)
async def domain_status(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DomainStatus:
    company = await _managed(db, user)
    return _status(company, await _pending(db, company))


@router.post("/me/verify-domain", response_model=DomainStatus)
async def start_check(
    body: StartCheck, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DomainStatus:
    """Start proving control of the website's domain. A new check replaces a pending one."""
    company = await _managed(db, user)
    domain = website_domain(company)
    if domain is None:
        raise HTTPException(
            422, "Add your organization's website first: its domain is the one to verify."
        )
    if is_shared(domain):
        raise HTTPException(
            422,
            f"{domain} is shared by many people or sites, so it can't be verified for one organization.",
        )
    await _limit(user)
    await db.refresh(company, with_for_update=True)
    since = datetime.now(UTC) - timedelta(days=1)
    recent = await db.scalar(
        select(func.count())
        .select_from(CompanyDomainCheck)
        .where(CompanyDomainCheck.company_id == company.id, CompanyDomainCheck.created_at > since)
    )
    if (recent or 0) >= MAX_CHECKS_PER_DAY:
        raise HTTPException(429, "Too many verification attempts today. Try again tomorrow.")
    check = CompanyDomainCheck(
        company_id=company.id, created_by=user.id, domain=domain, method=body.method
    )
    await db.execute(update(CompanyDomainCheck).where(
        CompanyDomainCheck.company_id == company.id, CompanyDomainCheck.used_at.is_(None)
    ).values(used_at=datetime.now(UTC)))
    if body.method in {"dns", "file"}:
        check.dns_value = secrets.token_urlsafe(24)
        check.expires_at = datetime.now(UTC) + DNS_TTL
    else:
        if not email_available():
            raise HTTPException(
                503, "Email isn't set up on this server yet. Use the DNS record instead."
            )
        name = (body.email_name or "").strip().lower()
        if not re.fullmatch(r"[a-z0-9._%+-]{1,64}", name):
            raise HTTPException(422, "Enter the part of the address before the @, such as “admin”.")
        token = secrets.token_urlsafe(32)
        check.email = f"{name}@{domain}"
        check.token_hash = _hash(token)
        check.expires_at = datetime.now(UTC) + EMAIL_TTL
        db.add(check)
        await db.flush()
        await enqueue_email(
            db,
            user.id,
            f"domain_verification:{check.id}",
            "domain_verification",
            f"Confirm {domain} for {company.name}",
            render_email(
                f"Confirm {domain} for {company.name}",
                f"{user.full_name or 'A member'} asked to show {domain} as verified on the "
                f"{company.name} page of Remote AI Platform. If you expected this, open the link "
                "within 15 minutes while signed in as the organization's owner or an admin. If not, "
                "ignore this email.",
                f"#coprofile?verify_domain={token}",
            ),
            to_address=check.email,
        )
    db.add(check)
    await db.flush()
    return _status(company, check)


@router.post("/me/verify-domain/check", response_model=DomainStatus)
async def check_dns(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DomainStatus:
    """Look up the DNS TXT record of the pending check now."""
    company = await _managed(db, user)
    await _limit(user)
    check = await _pending(db, company)
    if check is None or check.method not in {"dns", "file"}:
        raise HTTPException(409, "Start a DNS check first.")
    if check.method == "file":
        if not await _file_has(check.domain, check.dns_value or ""):
            raise HTTPException(409, "Check the file path and contents. Serve it over HTTPS without redirects.")
    elif not await _record_has(check.domain, check.dns_value or ""):
        raise HTTPException(
            409,
            "We couldn't find the record yet. Check its name and value; DNS changes can take up to an hour.",
        )
    await _verify(db, user, company, check)
    await db.flush()
    return _status(company, check if check.method == "join" else None)


@router.post("/verify-domain/confirm", response_model=DomainStatus)
async def confirm_email(
    body: ConfirmIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DomainStatus:
    """Open the emailed link: single use, before it expires, by the organization's owner or an admin."""
    await _limit(user)
    check = await db.scalar(
        select(CompanyDomainCheck).where(CompanyDomainCheck.token_hash == _hash(body.token))
    )
    expires = check.expires_at if check else None
    if expires is not None and expires.tzinfo is None:
        expires = expires.replace(tzinfo=UTC)
    if (
        check is None
        or check.used_at is not None
        or expires is None
        or expires <= datetime.now(UTC)
    ):
        raise HTTPException(410, "This link has expired or was already used. Start a new check.")
    company = await db.get(CompanyProfile, check.company_id)
    if company is None or await role_in(db, company, user.id) not in MANAGERS:
        raise HTTPException(403, "Sign in as the organization's owner or an admin to confirm.")
    if website_domain(company) != check.domain:
        raise HTTPException(409, "The organization's website changed since this link was sent.")
    await _verify(db, user, company, check)
    await db.flush()
    return _status(company, check if check.method == "join" else None)


@router.delete("/me/verify-domain", response_model=DomainStatus)
async def remove_verification(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DomainStatus:
    company = await _managed(db, user)
    await record_audit_event(db, "company.domain.removed", "company", str(company.id),
                             user.id, "MEMBER", {})
    company.domain_method = None
    company.verified_domain = None
    company.domain_verified_at = None
    await db.flush()
    return _status(company, await _pending(db, company))


async def _limit(user: User) -> None:
    allowed, _, _ = await check_bucket("domain-proof", str(user.id), 30, 3600)
    if not allowed:
        raise HTTPException(429, "Try again in an hour.")


@router.post("/me/verify-domain/join", response_model=DomainStatus)
async def request_invite(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> DomainStatus:
    from app.domains.notifications.models import Notification

    await _limit(user)
    company = await _managed(db, user)
    await db.refresh(company, with_for_update=True)
    check = await _pending(db, company)
    if (not check or check.method != "join" or check.created_by != user.id
            or check.domain != website_domain(company)):
        raise HTTPException(409, "Complete a new company check first.")
    owner = await db.scalar(select(CompanyProfile).where(
        CompanyProfile.verified_domain == check.domain, CompanyProfile.id != company.id,
    ).order_by(CompanyProfile.domain_verified_at.desc()))
    if not owner or badge_domain(owner) != check.domain:
        raise HTTPException(409, "Complete a new company check first.")
    check.used_at = datetime.now(UTC)
    db.add(Notification(
        user_id=owner.user_id, kind="company_join_request", title="Request to join your organization",
        body=f"{user.email} asked to join. If you recognize this person, invite them from your organization page.",
    ))
    await record_audit_event(db, "company.join.requested", "company", str(owner.id),
                             user.id, "MEMBER", {})
    return _status(company, None)


async def _file_has(domain: str, value: str) -> bool:
    import httpx

    from app.domains.social.news import _default_fetch

    try:
        response = await asyncio.wait_for(
            _default_fetch(f"https://{domain}/.well-known/rap-verify.txt", redirects=False), 10
        )
    except (httpx.HTTPError, TimeoutError):
        return False
    return response.status_code == 200 and response.content.strip() == f"{VALUE_PREFIX}{value}".encode()


async def _record_has(domain: str, value: str) -> bool:
    found = await lookup_txt(f"{RECORD_PREFIX}.{domain}")
    return f"{VALUE_PREFIX}{value}" in [v.strip() for v in found]


async def recheck_domains(db: AsyncSession, limit: int = 200) -> dict[str, int]:
    """Nightly: look up published proofs again a month after the last success. A proof that is gone keeps its
    badge for the rest of PUBLISHED_PROOF_TTL; the owner is told once."""
    from app.domains.notifications.models import Notification

    now = datetime.now(UTC)
    due = list(await db.scalars(
        select(CompanyProfile).where(
            CompanyProfile.domain_method.in_(("dns", "file")),
            CompanyProfile.domain_verified_at < now - RECHECK_AFTER,
            CompanyProfile.domain_verified_at > now - PUBLISHED_PROOF_TTL,
        ).order_by(CompanyProfile.domain_verified_at).limit(limit)
    ))
    out = {"renewed": 0, "missing": 0}
    for company in due:
        if not badge_domain(company):
            continue
        proof = await db.scalar(select(CompanyDomainCheck).where(
            CompanyDomainCheck.company_id == company.id,
            CompanyDomainCheck.domain == company.verified_domain,
            CompanyDomainCheck.method == company.domain_method,
            CompanyDomainCheck.used_at.is_not(None),
        ).order_by(CompanyDomainCheck.used_at.desc()).limit(1))
        value = (proof.dns_value if proof else None) or ""
        has = _file_has if company.domain_method == "file" else _record_has
        try:
            found = bool(value) and await has(company.verified_domain or "", value)
        except Exception:
            logger.warning("Domain proof lookup failed", exc_info=True)
            continue
        if found:
            company.domain_verified_at = now
            out["renewed"] += 1
        else:
            out["missing"] += 1
            since = company.domain_verified_at or now
            if now - since.replace(tzinfo=since.tzinfo or UTC) < RECHECK_AFTER + timedelta(days=3):
                continue  # may only be a short outage: look again tomorrow before telling anyone
            told = await db.scalar(select(Notification.id).where(
                Notification.user_id == company.user_id, Notification.kind == "company_domain_missing",
                Notification.created_at > now - PUBLISHED_PROOF_TTL,
            ).limit(1))
            if not told:
                db.add(Notification(
                    user_id=company.user_id, kind="company_domain_missing", title="Your domain proof is gone",
                    body=f"We no longer find the proof for {company.verified_domain}. Put it back or confirm the "
                         "domain again on your organization page, or the badge disappears within two weeks.",
                ))
        await db.commit()
    return out
