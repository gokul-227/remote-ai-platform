"""Optional two-step sign-in (TOTP authenticator app + one-time backup codes).

WorkOS can only require MFA for everyone, so this is the app's own, opt-in layer (owner
decision 2026-12-07). Identity still comes from WorkOS/Supabase; a member with two-step
sign-in turned on must also prove a code once per sign-in session before that session can
call anything except the method/path pairs in MFA_EXEMPT_REQUESTS.

- Codes: RFC 6238 (SHA-1, 6 digits, 30 s), one step of clock drift either way, and a code
  (time step) is never accepted twice.
- Secrets are Fernet-encrypted with a key derived from MFA_ENCRYPTION_KEY; backup codes are
  stored as SHA-256 hashes and each works once.
- Five wrong codes lock checking for 15 minutes.
"""

import base64
import hashlib
import hmac
import secrets
import struct
import time
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import quote

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.domains.auth.models import MfaSession, User, UserMfa

router = APIRouter(prefix="/auth/mfa", tags=["Two-step sign-in"])

STEP = 30
DIGITS = 6
MAX_FAILURES = 5
LOCK = timedelta(minutes=15)
SESSION_TTL = timedelta(days=30)
BACKUP_CODES = 10
ISSUER = "Remote AI Platform"
MFA_REQUIRED = "mfa_required"
# Reachable by a signed-in member whose session has not passed the code check yet.
MFA_EXEMPT_REQUESTS = frozenset(
    {
        ("GET", "/api/v1/auth/mfa/status"),
        ("POST", "/api/v1/auth/mfa/verify"),
        ("GET", "/api/v1/auth/me"),
        ("POST", "/api/v1/auth/workos/logout"),
    }
)


# ---------------------------------------------------------------- crypto + TOTP
def _fernet() -> Fernet:
    if not settings.MFA_ENCRYPTION_KEY:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Two-step sign-in is not available right now."
        )
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"rap-mfa", info=b"v1").derive(
        settings.MFA_ENCRYPTION_KEY.encode()
    )
    return Fernet(base64.urlsafe_b64encode(key))


def _totp(secret_b32: str, step: int) -> str:
    key = base64.b32decode(secret_b32 + "=" * (-len(secret_b32) % 8), casefold=True)
    digest = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % 10**DIGITS).zfill(DIGITS)


def _matching_step(secret_b32: str, code: str, now: float, last_step: int) -> int | None:
    current = int(now // STEP)
    for step in (current - 1, current, current + 1):
        if step > last_step and hmac.compare_digest(_totp(secret_b32, step), code):
            return step
    return None


def _hash_code(code: str) -> str:
    return hashlib.sha256(code.replace("-", "").strip().lower().encode()).hexdigest()


def session_key(user_id: uuid.UUID, session_id: str | None, token_fingerprint: str) -> str:
    """Use the provider session ID, or bind old tokens to their exact fingerprint.

    A legacy token without a session claim must re-verify after refresh; it must
    never share a verification with another token minted in the same second.
    """
    if not session_id and not token_fingerprint:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid sign-in session")
    raw = f"{user_id}|{session_id or f'token:{token_fingerprint}'}"
    return hashlib.sha256(raw.encode()).hexdigest()


async def session_verified(db: AsyncSession, key: str) -> bool:
    row = await db.scalar(select(MfaSession).where(MfaSession.session_key == key))
    return row is not None and row.expires_at.replace(
        tzinfo=row.expires_at.tzinfo or UTC
    ) > datetime.now(UTC)


# ---------------------------------------------------------------- API
class StatusOut(BaseModel):
    enabled: bool
    session_verified: bool
    available: bool


class SetupOut(BaseModel):
    secret: str
    otpauth_uri: str


class CodeIn(BaseModel):
    code: str = Field(min_length=6, max_length=20)


class EnableOut(BaseModel):
    backup_codes: list[str]


def _current_session_key(request: Request, user: User) -> str:
    identity = getattr(request.state, "auth_identity", None)
    return session_key(
        user.id,
        getattr(identity, "session_id", None),
        getattr(request.state, "auth_token_fingerprint", ""),
    )


async def _mark_verified(db: AsyncSession, user: User, key: str) -> None:
    await db.execute(delete(MfaSession).where(MfaSession.session_key == key))
    db.add(MfaSession(user_id=user.id, session_key=key, expires_at=datetime.now(UTC) + SESSION_TTL))


async def _check(db: AsyncSession, mfa: UserMfa, code: str, allow_backup: bool) -> bool:
    now = datetime.now(UTC)
    if mfa.locked_until and mfa.locked_until.replace(tzinfo=mfa.locked_until.tzinfo or UTC) > now:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many wrong codes. Try again in 15 minutes."
        )
    secret = _fernet().decrypt(mfa.secret_encrypted.encode()).decode()
    code = code.strip().replace(" ", "")
    ok = False
    if code.isdigit() and len(code) == DIGITS:
        step = _matching_step(secret, code, time.time(), mfa.last_step)
        if step is not None:
            mfa.last_step, ok = step, True
    elif allow_backup:
        hashed = _hash_code(code)
        if hashed in mfa.backup_codes:
            mfa.backup_codes = [c for c in mfa.backup_codes if c != hashed]
            ok = True
    if ok:
        mfa.failed_attempts, mfa.locked_until = 0, None
    else:
        mfa.failed_attempts += 1
        if mfa.failed_attempts >= MAX_FAILURES:
            mfa.failed_attempts, mfa.locked_until = 0, now + LOCK
    return ok


def _user_dep():  # noqa: ANN202 - resolved lazily to avoid an import cycle
    from app.domains.auth.dependencies import get_current_user

    return get_current_user


async def _lock_mfa(db: AsyncSession, user: User) -> UserMfa | None:
    """Serialize enrolment, replay checks and lockout updates for this account.

    Lock the user first, including before a factor exists, so setup cannot replace
    a factor concurrently with enable. Refresh the identity-map instance: the
    authentication dependency may have loaded it before another request committed.
    PostgreSQL holds these locks until the endpoint commits or rolls back.
    """
    await db.scalar(
        select(User)
        .where(User.id == user.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return await db.scalar(
        select(UserMfa)
        .where(UserMfa.user_id == user.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


@router.get("/status", response_model=StatusOut)
async def mfa_status(
    request: Request, user: User = Depends(_user_dep()), db: AsyncSession = Depends(get_db)
) -> StatusOut:
    verified = user.mfa_enabled and await session_verified(db, _current_session_key(request, user))
    return StatusOut(
        enabled=user.mfa_enabled,
        session_verified=verified,
        available=bool(settings.MFA_ENCRYPTION_KEY),
    )


@router.post("/setup", response_model=SetupOut)
async def mfa_setup(
    user: User = Depends(_user_dep()), db: AsyncSession = Depends(get_db)
) -> SetupOut:
    mfa = await _lock_mfa(db, user)
    if user.mfa_enabled:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Two-step sign-in is already on. Turn it off first to change it.",
        )
    secret = base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")
    blob = _fernet().encrypt(secret.encode()).decode()
    if mfa is None:
        db.add(UserMfa(user_id=user.id, secret_encrypted=blob, backup_codes=[]))
    else:
        mfa.secret_encrypted, mfa.confirmed_at, mfa.last_step, mfa.backup_codes = blob, None, 0, []
    await db.commit()
    label = quote(f"{ISSUER}:{user.email}")
    uri = f"otpauth://totp/{label}?secret={secret}&issuer={quote(ISSUER)}&digits={DIGITS}&period={STEP}"
    return SetupOut(secret=secret, otpauth_uri=uri)


@router.post("/enable", response_model=EnableOut)
async def mfa_enable(
    body: CodeIn,
    request: Request,
    user: User = Depends(_user_dep()),
    db: AsyncSession = Depends(get_db),
) -> EnableOut:
    mfa = await _lock_mfa(db, user)
    if mfa is None or user.mfa_enabled:
        raise HTTPException(status.HTTP_409_CONFLICT, "Start setup first.")
    if not await _check(db, mfa, body.code, allow_backup=False):
        await db.commit()
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "That code didn't match. Check the time on your phone and try again.",
        )
    codes = [f"{secrets.token_hex(2)}-{secrets.token_hex(3)}" for _ in range(BACKUP_CODES)]
    mfa.backup_codes = [_hash_code(c) for c in codes]
    mfa.confirmed_at = datetime.now(UTC)
    user.mfa_enabled = True
    await _mark_verified(db, user, _current_session_key(request, user))
    await db.commit()
    return EnableOut(backup_codes=codes)


@router.post("/verify", status_code=status.HTTP_204_NO_CONTENT)
async def mfa_verify(
    body: CodeIn,
    request: Request,
    user: User = Depends(_user_dep()),
    db: AsyncSession = Depends(get_db),
) -> None:
    mfa = await _lock_mfa(db, user)
    if not user.mfa_enabled or mfa is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Two-step sign-in is off.")
    try:
        ok = await _check(db, mfa, body.code, allow_backup=True)
    except HTTPException:
        await _two_step_failed(request, user, "locked")
        raise
    if not ok:
        await db.commit()
        await _two_step_failed(request, user, "wrong_code")
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code didn't match.")
    await _mark_verified(db, user, _current_session_key(request, user))
    await db.commit()


async def _two_step_failed(request: Request, user: User, reason: str) -> None:
    """A failed sign-in (F086): the second step of signing in did not pass."""
    from app.core.security_events import SIGN_IN_FAILED, record_security_event

    await record_security_event(
        SIGN_IN_FAILED,
        actor_id=user.id,
        actor_role=getattr(user.role, "value", None),
        resource_id=str(user.id),
        payload={"method": "two_step", "reason": reason},
        request=request,
        dedup_key=f"two_step:{user.id}:{reason}",
        dedup_seconds=60,
    )


@router.post("/disable", status_code=status.HTTP_204_NO_CONTENT)
async def mfa_disable(
    body: CodeIn, user: User = Depends(_user_dep()), db: AsyncSession = Depends(get_db)
) -> None:
    mfa = await _lock_mfa(db, user)
    if not user.mfa_enabled or mfa is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Two-step sign-in is already off.")
    if not await _check(db, mfa, body.code, allow_backup=True):
        await db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code didn't match.")
    user.mfa_enabled = False
    await db.delete(mfa)
    await db.execute(delete(MfaSession).where(MfaSession.user_id == user.id))
    await db.commit()
