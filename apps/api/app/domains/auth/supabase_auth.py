"""Supabase Auth JWT verification.

The only identity path: every API request and WebSocket connection is
authenticated by verifying a Supabase-issued access token.

Supabase Auth signs tokens asymmetrically (ES256 by default on new/rotated
projects) and publishes the verification keys at a JWKS endpoint, so this
backend verifies tokens purely from the public key -- it never holds a
Supabase secret and never calls back into Supabase on the request path
(the JWKS client caches keys in-process).
"""

import time
from dataclasses import dataclass

import jwt
import structlog
from fastapi import HTTPException, status
from jwt import PyJWKClient
from pydantic import EmailStr, TypeAdapter, ValidationError

from app.core.config import settings

logger = structlog.get_logger(__name__)

_jwks_client: PyJWKClient | None = None


@dataclass(frozen=True)
class SupabaseIdentity:
    user_id: str
    email: str | None
    issued_at: int | None = None
    # "supabase" (primary) or the `provider` name of an allow-listed extra issuer.
    provider: str = "supabase"
    # Extra issuers must assert the email is verified before it can link an account.
    email_verified: bool = True
    # Verified provider session id: Supabase `session_id` or WorkOS `sid`.
    session_id: str | None = None
    # WorkOS access tokens carry no verified email: ask the WorkOS API on first sign-in.
    verify_email_with_provider: bool = False
    # The person's name as the provider holds it (Supabase user_metadata), so
    # new accounts show a real name instead of the "Member" placeholder.
    display_name: str | None = None
    confirmed_email: bool = False
    sign_in_provider: str | None = None


def _refused(exc: Exception) -> HTTPException:
    """401 for a bad token; 503 when the provider's keys could not be fetched.

    The second case says nothing about the token, and a 401 would sign the member out.
    Only the error class is logged: messages can quote token content.
    """
    unreachable = isinstance(exc, jwt.PyJWKClientConnectionError)
    logger.warning(
        "access_token_refused", reason=type(exc).__name__, provider_unreachable=unreachable
    )
    if unreachable:
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sign-in is temporarily unavailable",
        )
    return _unauthorized()


def _metadata_name(payload: dict) -> str | None:
    meta = payload.get("user_metadata")
    if not isinstance(meta, dict):
        return None
    for key in ("full_name", "name"):
        value = meta.get(key)
        if isinstance(value, str) and value.strip():
            return " ".join(value.split())[:255]
    return None


def _get_jwks_client() -> PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        if not settings.SUPABASE_JWKS_URL:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Sign-in is temporarily unavailable",
            )
        _jwks_client = PyJWKClient(
            settings.SUPABASE_JWKS_URL,
            cache_keys=True,
            lifespan=settings.SUPABASE_JWKS_CACHE_SECONDS,
            # A slow Supabase must not hold a request (or thread) for 30 s.
            timeout=5,
        )
    return _jwks_client


# PyJWKClient refetches the key set whenever a token names a key id it
# hasn't seen, so made-up `kid`s would let anyone force an outbound fetch
# per request. Allow one such refresh per interval (enough for a real key
# rotation) and reject other unknown ids from the cached set.
UNKNOWN_KID_REFRESH_SECONDS = 60
_last_unknown_kid_refresh = 0.0


def _signing_key(token: str):  # noqa: ANN202 - PyJWK
    global _last_unknown_kid_refresh
    client = _get_jwks_client()
    kid = jwt.get_unverified_header(token).get("kid")
    if kid is not None:
        known = {k.key_id for k in client.get_signing_keys()}
        if kid not in known:
            now = time.monotonic()
            if now - _last_unknown_kid_refresh < UNKNOWN_KID_REFRESH_SECONDS:
                raise jwt.InvalidTokenError("Unknown signing key")
            _last_unknown_kid_refresh = now
    return client.get_signing_key_from_jwt(token)


def verify_supabase_token(token: str) -> SupabaseIdentity:
    """Verify a Supabase Auth access token and return the caller's identity.

    Deliberately does not read a business `role` claim from the token --
    Supabase's own `role` claim is the Postgres/RLS role (anon/authenticated/
    service_role), not this app's ENGINEER/COMPANY/ADMIN role, and metadata
    claims are either client-editable (user_metadata) or a second source of
    truth to keep in sync (app_metadata). This app's role stays exclusively
    in its own `users` table, looked up by the verified user_id.
    """
    try:
        signing_key = _signing_key(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256", "EdDSA"],
            audience=settings.SUPABASE_JWT_AUDIENCE,
            # Belt-and-suspenders: the signing key itself is already fetched
            # from *this* project's own JWKS endpoint (derived from
            # SUPABASE_URL), so a token from a different Supabase project
            # would already fail signature verification above. Checking
            # `iss` too costs nothing and guards against any future JWKS
            # client change (e.g. a shared/cached client across projects)
            # that might otherwise accept a same-algorithm token signed by
            # a different Supabase project.
            issuer=(
                f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1" if settings.SUPABASE_URL else None
            ),
            # PyJWT validates exp/iat/aud only when present; a token without
            # an expiry would never expire, so these claims are mandatory.
            options={
                "verify_iss": bool(settings.SUPABASE_URL),
                "require": ["exp", "iat", "sub", "aud"]
                + (["iss"] if settings.SUPABASE_URL else []),
            },
        )
    except (jwt.PyJWTError, TypeError, ValueError, OverflowError) as exc:
        raise _refused(exc) from exc

    _validate_claims(payload)
    # Read only the verified top-level claim, never client-editable metadata.
    # Legacy tokens may omit it; a present but malformed identifier fails closed.
    session_id = payload.get("session_id")
    if "session_id" in payload and (
        not isinstance(session_id, str)
        or not session_id
        or session_id != session_id.strip()
        or len(session_id) > 255
    ):
        raise HTTPException(status_code=401, detail="Invalid token")
    sub = payload.get("sub")
    if not sub:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    return SupabaseIdentity(
        user_id=sub,
        email=payload.get("email"),
        issued_at=payload.get("iat"),
        display_name=_metadata_name(payload),
        confirmed_email=payload.get("email_verified") is True,
        sign_in_provider=(payload.get("app_metadata") or {}).get("provider")
        if isinstance(payload.get("app_metadata"), dict) else None,
        session_id=session_id,
    )


def _validate_claims(payload: dict) -> None:
    """Reject coercible or structured claims before they reach account logic."""
    sub = payload.get("sub")
    if not isinstance(sub, str) or not sub.strip() or len(sub) > 255:
        raise HTTPException(status_code=401, detail="Invalid token")
    for name in ("iat", "exp", "nbf"):
        if name in payload and type(payload[name]) is not int:
            raise HTTPException(status_code=401, detail="Invalid token")
    email = payload.get("email")
    if email is not None:
        if not isinstance(email, str) or len(email) > 255:
            raise HTTPException(status_code=401, detail="Invalid token")
        try:
            payload["email"] = TypeAdapter(EmailStr).validate_python(email)
        except ValidationError as exc:
            raise HTTPException(status_code=401, detail="Invalid token") from exc


# ── Additional issuers (dual validation) ──────────────────────────────────────

_extra_jwks_clients: dict[tuple[str, str, str, str], PyJWKClient] = {}


def _extra_issuer_config(issuer: str) -> dict[str, str] | None:
    entries = settings.extra_issuers
    matches = [item for item in entries if item["issuer"] == issuer]
    if len(matches) == 1:
        item = matches[0]
        if (
            item["provider"] != "supabase"
            and len(item["provider"]) <= 32
            and sum(entry["provider"] == item["provider"] for entry in entries) == 1
        ):
            return item
    return None


def _extra_client(config: dict[str, str]) -> PyJWKClient:
    cache_key = (config["issuer"], config["jwks_url"], config["audience"], config["provider"])
    client = _extra_jwks_clients.get(cache_key)
    if client is None:
        client = PyJWKClient(
            config["jwks_url"],
            cache_keys=True,
            lifespan=settings.SUPABASE_JWKS_CACHE_SECONDS,
            timeout=5,
        )
        _extra_jwks_clients[cache_key] = client
    return client


def _verify_extra_issuer_token(token: str, config: dict[str, str]) -> SupabaseIdentity:
    try:
        signing_key = _extra_client(config).get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256", "EdDSA"],
            audience=config["audience"],
            issuer=config["issuer"],
            options={"require": ["exp", "iat", "sub", "aud", "iss"]},
        )
    except (jwt.PyJWTError, TypeError, ValueError, OverflowError) as exc:
        raise _refused(exc) from exc
    _validate_claims(payload)
    sub = payload.get("sub")
    if not sub:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    return SupabaseIdentity(
        user_id=sub,
        email=payload.get("email"),
        issued_at=payload.get("iat"),
        provider=config["provider"],
        email_verified=payload.get("email_verified") is True,
    )


_workos_jwks_client: PyJWKClient | None = None


def _workos_client() -> PyJWKClient:
    global _workos_jwks_client
    if _workos_jwks_client is None:
        _workos_jwks_client = PyJWKClient(
            settings.WORKOS_JWKS_URL,
            cache_keys=True,
            lifespan=settings.SUPABASE_JWKS_CACHE_SECONDS,
            timeout=5,
        )
    return _workos_jwks_client


def _unauthorized(detail: str = "Invalid or expired token") -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


def verify_workos_token(token: str) -> SupabaseIdentity:
    """Verify a WorkOS AuthKit access token.

    Keys come from this client's own JWKS (a token for another WorkOS client
    fails the signature), `iss` must be one of this client's issuers, and
    `aud`, when present, must be this client id. AuthKit access tokens carry
    no email by default: the verified email is read from the WorkOS API the
    first time a subject is seen (auth/service.py).
    """
    try:
        signing_key = _workos_client().get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256", "ES256"],
            options={"require": ["exp", "iat", "sub", "iss"], "verify_aud": False},
        )
    except jwt.PyJWTError as exc:
        raise _refused(exc) from exc
    if str(payload.get("iss", "")).rstrip("/") not in settings.workos_issuers:
        raise _unauthorized("Invalid token")
    aud = payload.get("aud")
    if aud is not None:
        auds = aud if isinstance(aud, list) else [aud]
        if settings.WORKOS_CLIENT_ID not in auds:
            raise _unauthorized("Invalid token")
    sub = payload.get("sub")
    if not sub:
        raise _unauthorized("Invalid token")
    email = payload.get("email")
    return SupabaseIdentity(
        user_id=str(sub),
        email=email,
        issued_at=payload.get("iat"),
        provider="workos",
        confirmed_email=payload.get("email_verified") is True,
        sign_in_provider=payload.get("authentication_method"),
        # Only an explicit claim (custom JWT template) counts here; otherwise
        # the service asks the WorkOS API.
        email_verified=bool(email and payload.get("email_verified") is True),
        session_id=payload.get("sid"),
        verify_email_with_provider=not (email and payload.get("email_verified") is True),
    )


def verify_access_token(token: str) -> SupabaseIdentity:
    """Verify a bearer token from Supabase, WorkOS AuthKit or an allow-listed extra issuer.

    The issuer is read from the unverified payload only to pick the key set;
    every claim is then verified against that issuer's own JWKS. A token whose
    issuer is on no list is rejected before any key fetch. With
    AUTH_ACCEPT_SUPABASE=false, Supabase tokens are refused (after migration).
    """
    extra = settings.extra_issuers
    if not extra and not settings.workos_enabled:
        if not settings.AUTH_ACCEPT_SUPABASE:
            raise _unauthorized()
        return verify_supabase_token(token)
    try:
        issuer = jwt.decode(token, options={"verify_signature": False}).get("iss")
    except (jwt.PyJWTError, TypeError, ValueError, OverflowError) as exc:
        raise _unauthorized() from exc
    if not isinstance(issuer, str) or not issuer:
        raise _unauthorized("Invalid token")
    if settings.workos_enabled and issuer.rstrip("/") in settings.workos_issuers:
        return verify_workos_token(token)
    supabase_issuer = (
        f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1" if settings.SUPABASE_URL else None
    )
    if issuer == supabase_issuer:
        if not settings.AUTH_ACCEPT_SUPABASE:
            raise _unauthorized()
        return verify_supabase_token(token)
    config = _extra_issuer_config(str(issuer))
    if config is None:
        raise _unauthorized()
    return _verify_extra_issuer_token(token, config)
