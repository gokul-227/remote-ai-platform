"""
FastAPI authentication and authorization dependencies.
"""

import hashlib
from collections.abc import Callable
from datetime import UTC

import jwt
import structlog
from fastapi import Depends, HTTPException, Request, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import AuthenticationError
from app.domains.analytics.attribution import first_touch
from app.domains.auth import supabase_auth
from app.domains.auth.models import User, UserRole
from app.domains.auth.repository import UserRepository
from app.domains.auth.service import AuthService
from app.services.ai.metering import set_ai_actor

logger = structlog.get_logger(__name__)

_auth_failures: list[float] = []


def record_auth_failure(kind: str) -> None:
    """Count rejected bearer tokens; a burst inside 10 minutes posts to #security."""
    import time

    from app.services import slack, slack_events

    now = time.monotonic()
    _auth_failures.append(now)
    while _auth_failures and _auth_failures[0] < now - 600:
        _auth_failures.pop(0)
    burst = slack_events.threshold("security.auth_failures") or settings.SLACK_AUTH_FAILURE_BURST
    if len(_auth_failures) >= burst:
        slack.notify(
            "security",
            f":rotating_light: {len(_auth_failures)} rejected sign-in tokens in 10 minutes",
            event="security.auth_failures",
            dedup_key="auth-failure-burst",
            fields={"latest": kind},
        )


security_scheme = HTTPBearer(auto_error=False)


async def get_auth_service(db: AsyncSession = Depends(get_db)) -> AuthService:
    repo = UserRepository(db)
    return AuthService(repo)


async def authenticate_bearer_token(
    token: str, db: AsyncSession, request: Request | None = None, mfa_exempt: bool = False
) -> User:
    """Resolve a raw Supabase access token to an active, non-revoked User.

    Shared by the HTTP `get_current_user` dependency and every WebSocket
    endpoint (where the token arrives as a query parameter). Fails closed: a
    token that doesn't verify never resolves to a user.
    """
    # Verification may fetch the JWKS over the network (synchronously); keep
    # that off the event loop so one slow fetch can't stall every request.
    identity = await run_in_threadpool(supabase_auth.verify_access_token, token)
    referral = None
    if request and request.method == "GET" and request.url.path == "/api/v1/auth/me":
        referral = request.headers.get("x-rap-referral")
    repo = UserRepository(db, referral)
    touch = first_touch(request.headers.get("x-rap-landing")) if request else {}
    user = await AuthService(repo, touch).get_or_create_user(identity)
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "This account is suspended. If you think this is a mistake, "
                f"contact {settings.SUPPORT_EMAIL} to appeal."
            ),
        )
    if _session_revoked(user, identity.issued_at):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been revoked. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if (
        identity.email_verified is True
        and identity.email
        and identity.email.strip().lower() == user.email.strip().lower()
        and identity.email.strip().lower() in settings.ADMIN_EMAILS
        and user.role != UserRole.ADMIN
    ):
        previous = user.role
        user.role = UserRole.ADMIN
        await record_audit_event(
            repo.db,
            "admin.bootstrap",
            "user",
            str(user.id),
            user.id,
            "SYSTEM",
            {"previous_role": getattr(previous, "value", str(previous)), "source": "ADMIN_EMAILS"},
        )
        await repo.db.flush()
    # Ensure all server-default/onupdate columns are loaded within the async context
    # to avoid MissingGreenlet during Pydantic serialization.
    await repo.db.refresh(user)
    token_fingerprint = hashlib.sha256(token.encode()).hexdigest()
    if request is not None:
        request.state.auth_identity = identity
        request.state.auth_token_fingerprint = token_fingerprint
    # Optional two-step sign-in: this sign-in session must have passed the code check.
    if user.mfa_enabled and not mfa_exempt:
        from app.domains.auth.mfa import MFA_REQUIRED, session_key, session_verified

        if not await session_verified(
            repo.db, session_key(user.id, identity.session_id, token_fingerprint)
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=MFA_REQUIRED,
                headers={"WWW-Authenticate": "Bearer", "X-MFA-Required": "1"},
            )
    if user.role == UserRole.ADMIN:
        await _record_staff_sign_in(user, identity, request)
    # Retention: the first authenticated request of a day after the sign-up day.
    from app.domains.analytics.service import note_returning_session

    await note_returning_session(repo.db, user.id, user.created_at)
    # Attribute any AI calls made while serving this request to this user.
    set_ai_actor(user.id, repo.db, unlimited=user.role == UserRole.ADMIN)
    # Which staff act as global administrators on member endpoints (OD-2).
    from app.domains.auth.staff_access import load_staff_scope

    await load_staff_scope(repo.db, user)
    return user


# Staff sign-in sessions already recorded by this process (saves a Redis round trip per request).
_staff_sessions_seen: set[str] = set()
STAFF_SIGN_IN_GROUP_SECONDS = 12 * 3600


async def _record_staff_sign_in(user: User, identity: object, request: Request | None) -> None:
    """Record a staff account's sign-in session once (F086). A session is the provider's session
    id; tokens without one are grouped per account for 12 hours."""
    session = getattr(identity, "session_id", None) or "no-session-id"
    key = f"{user.id}:{session}"
    if key in _staff_sessions_seen:
        return
    from app.core.security_events import STAFF_SIGN_IN, record_security_event

    if len(_staff_sessions_seen) > 10_000:
        _staff_sessions_seen.clear()
    _staff_sessions_seen.add(key)
    await record_security_event(
        STAFF_SIGN_IN,
        actor_id=user.id,
        actor_role=UserRole.ADMIN.value,
        resource_id=str(user.id),
        payload={"provider": getattr(identity, "provider", None),
                 "two_step": bool(user.mfa_enabled)},
        request=request,
        dedup_key=hashlib.sha256(key.encode()).hexdigest()[:32],
        dedup_seconds=STAFF_SIGN_IN_GROUP_SECONDS,
    )


def _session_revoked(user: User, issued_at: int | None) -> bool:
    """True if the token predates the user's last sign-out-everywhere."""
    revoked_at = user.sessions_revoked_at
    if revoked_at is None:
        return False
    if issued_at is None:
        # Cannot prove the token postdates the revocation.
        return True
    if revoked_at.tzinfo is None:  # SQLite in tests drops the offset
        revoked_at = revoked_at.replace(tzinfo=UTC)
    # iat has whole-second precision; a token minted in the same second as
    # the revocation is treated as revoked.
    return issued_at <= int(revoked_at.timestamp())


# ASGI scope key set only by app/domains/slack/api.py when it calls the API
# in-process for a linked staff member. Network clients cannot set scope keys
# (servers build the scope; headers land in scope["headers"]), so this is not
# reachable from outside the process.
SLACK_ACTOR_SCOPE_KEY = "rap.slack_actor"


async def _slack_actor(actor: object, db: AsyncSession) -> User:
    import uuid

    from app.core.audit import audit_channel

    user = await db.get(User, uuid.UUID(str(actor)))
    if user is None or not user.is_active or user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authorised")
    audit_channel.set("slack")
    set_ai_actor(user.id, db, unlimited=True)
    return user


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Security(security_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """
    Validates bearer token and returns authenticated DB user.
    Raises 401 unconditionally if the token is missing or invalid — there is no
    DEBUG-mode fallback/mock user, regardless of settings.DEBUG.
    """
    actor = request.scope.get(SLACK_ACTOR_SCOPE_KEY)
    if actor:
        return await _slack_actor(actor, db)
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials missing",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    try:
        from app.domains.auth.mfa import MFA_EXEMPT_REQUESTS

        return await authenticate_bearer_token(
            token,
            db,
            request=request,
            mfa_exempt=(request.method, request.url.path) in MFA_EXEMPT_REQUESTS,
        )
    except HTTPException as e:
        if e.status_code == status.HTTP_401_UNAUTHORIZED and e.detail != "mfa_required":
            record_auth_failure("rejected token")
        raise
    except AuthenticationError as e:
        record_auth_failure("invalid token")
        # AuthenticationError messages are authored by this app's own code
        # (see app.domains.auth.service) -- e.g. "Invalid token: missing
        # subject (sub)" -- so they're safe to return to the client verbatim.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(e),
            headers={"WWW-Authenticate": "Bearer"},
        ) from e
    except SQLAlchemyError as e:
        # The database, not the token, failed: answering 401 would sign the member out.
        logger.exception("Authentication could not reach the database")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sign-in is temporarily unavailable. Please try again shortly.",
        ) from e
    except Exception as e:
        # Anything else here (a raw jwt decode error on a malformed token, a bug) is NOT authored
        # by this app and must never be echoed to the client: such messages can carry SQL
        # fragments, driver details or library-internal state. A token the library rejects is
        # expected; anything else is logged with its traceback so it reaches error tracking.
        # Either way the client gets a generic 401.
        if isinstance(e, jwt.PyJWTError):
            logger.warning("Authentication refused a token", error=type(e).__name__)
        else:
            logger.exception("Authentication failed with an unexpected error")
        record_auth_failure("unexpected error")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials",
            headers={"WWW-Authenticate": "Bearer"},
        ) from e


async def get_optional_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Security(security_scheme),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Returns User if valid bearer token present, else None."""
    if not credentials or not credentials.credentials:
        return None
    try:
        return await get_current_user(request, credentials, db)
    except HTTPException:
        return None


def require_role(*allowed_roles: UserRole) -> Callable:
    """
    Factory for role-based access control dependency.
    Example: Depends(require_role(UserRole.COMPANY, UserRole.ADMIN))
    """

    # One kind of member: the professional (ENGINEER) and organisation (COMPANY)
    # abilities belong to every account, staff included -- an admin is also a
    # user of the product. ADMIN-only endpoints stay an explicit, separate grant
    # that members never pass. Ownership checks in each endpoint still decide
    # *what* a member may change.
    member_ok = bool({UserRole.ENGINEER, UserRole.COMPANY} & set(allowed_roles))
    staff_only = set(allowed_roles) == {UserRole.ADMIN}

    async def role_checker(
        request: Request,
        current_user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        if member_ok and current_user.role in (UserRole.ENGINEER, UserRole.COMPANY, UserRole.ADMIN):
            return current_user
        if current_user.role not in allowed_roles:
            if staff_only:
                from app.services import slack

                slack.notify(
                    "security",
                    ":no_entry: Non-staff account tried a staff endpoint",
                    event="security.staff_denied",
                    dedup_key=f"staff-denied:{current_user.id}",
                    fields={"user": str(current_user.id), "path": request.url.path[:200]},
                )
                from app.core.security_events import STAFF_ACCESS_DENIED, record_security_event

                await record_security_event(
                    STAFF_ACCESS_DENIED,
                    actor_id=current_user.id,
                    actor_role=current_user.role.value,
                    resource_id=str(current_user.id),
                    payload={"reason": "not_staff", "method": request.method,
                             "path": request.url.path[:200]},
                    request=request,
                    dedup_key=f"{current_user.id}:{request.url.path[:200]}",
                )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"User role '{current_user.role.value}' is not permitted to access this resource. Required: {[r.value for r in allowed_roles]}",
            )
        if staff_only:
            # Least privilege inside the staff console (app/domains/admin/staff.py).
            from app.domains.admin.staff import enforce_staff_scope

            await enforce_staff_scope(request, current_user.id, db)
            from app.domains.admin import staff_devices

            await staff_devices.note(request, current_user.id, db)
        return current_user

    return role_checker
