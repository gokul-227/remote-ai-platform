"""
Auth service: maps a verified Supabase identity to this app's user record.

Identity (who you are) comes from Supabase Auth; everything else (role, name,
profile) lives in this app's own `users` table. Tokens are verified in
`supabase_auth.verify_supabase_token`; this module never issues tokens.
"""

import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.domains.analytics.service import emit_analytics_event
from app.domains.auth import workos_client
from app.domains.auth.models import (
    DeletedIdentity,
    User,
    UserIdentity,
    UserRole,
    identity_hash,
    is_placeholder_name,
)
from app.domains.auth.repository import UserRepository
from app.domains.auth.schemas import UserCreate
from app.domains.auth.supabase_auth import SupabaseIdentity

logger = get_logger("auth.service")


PLACEHOLDER_NAME = "Member"


async def _fill_placeholder_name(db: AsyncSession, user: User, name: str | None) -> None:
    """Replace the "Member" placeholder with the provider's name, once."""
    if name and user.full_name == PLACEHOLDER_NAME:
        user.full_name = name[:255]
        await db.flush()


def _profile_prefill(wos_user: dict) -> dict[str, str]:
    """Name and photo from the provider (Google, LinkedIn, ...) for a new account only."""
    out: dict[str, str] = {}
    name = " ".join(str(wos_user.get(k) or "").strip() for k in ("first_name", "last_name")).strip()
    if name:
        out["full_name"] = name[:255]
    photo = wos_user.get("profile_picture_url")
    if isinstance(photo, str) and photo.startswith("https://") and len(photo) <= 2048:
        out["avatar_url"] = photo
    return out


async def _workos_verified_identity(
    identity: SupabaseIdentity,
) -> tuple[SupabaseIdentity, dict[str, str]]:
    """Fill email/email_verified for a first-seen WorkOS subject from the WorkOS API.

    AuthKit access tokens carry no email. The API's `email_verified` is the
    only thing that may link this identity to an existing account; if WorkOS
    cannot be asked, sign-in fails closed rather than guessing.
    """
    from dataclasses import replace

    if not workos_client.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sign-in is temporarily unavailable. Please try again shortly.",
        )
    try:
        wos_user = await workos_client.get_user(identity.user_id)
    except Exception as exc:  # noqa: BLE001 - logged; never echo provider internals
        if isinstance(exc, workos_client.PROVIDER_ERRORS):
            logger.warning("WorkOS user lookup failed", error=type(exc).__name__)
        else:
            logger.exception("WorkOS user lookup raised an unexpected error")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sign-in is temporarily unavailable. Please try again shortly.",
        ) from exc
    email = wos_user.get("email") or None
    return replace(
        identity,
        email=email.strip().lower() if isinstance(email, str) else None,
        email_verified=bool(email and wos_user.get("email_verified") is True),
    ), _profile_prefill(wos_user)



async def _record_signup(
    db: AsyncSession,
    user_id: uuid.UUID,
    provider: str,
    identity: SupabaseIdentity,
    referred: bool,
    touch: dict[str, str] | None = None,
) -> None:
    """signup_completed (with first-touch attribution from the request) and, when the
    identity provider has verified the address, email_verified. Server side only."""
    props: dict[str, object] = dict(touch or {})
    props["provider"] = provider
    props["referred"] = referred
    await emit_analytics_event(db, "signup_completed", user_id, props)
    if identity.email_verified is True:
        await emit_analytics_event(db, "email_verified", user_id, {"provider": provider})

class AuthService:
    def __init__(self, user_repo: UserRepository, touch: dict[str, str] | None = None):
        self.touch = touch or {}
        self.user_repo = user_repo

    async def get_or_create_user(self, identity: SupabaseIdentity) -> User:
        """Find the user for a verified identity, creating one on first sign-in."""
        if identity.provider != "supabase":
            return await self._user_for_linked_identity(identity)
        user = await self.user_repo.get_by_auth_subject(identity.user_id)
        if user:
            await _fill_placeholder_name(self.user_repo.db, user, identity.display_name)
            return user

        # This account was deleted. Refuse every token for the subject: one
        # minted later by refreshing the old session has a later `iat` but is
        # not a new sign-in, and would otherwise silently re-create the
        # account (DATA-04). Signing up again yields a new Supabase user and
        # subject once the old one is erased.
        if (
            await self.user_repo.db.get(DeletedIdentity, identity_hash(identity.user_id))
            is not None
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="This account was deleted. Sign up again to create a new one.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        if identity.email:
            user = await self.user_repo.get_by_email(identity.email)
            if user:
                if user.auth_subject or await self.user_repo.db.scalar(
                    select(UserIdentity.id).where(UserIdentity.user_id == user.id).limit(1)
                ):
                    # A different identity claims this email. Supabase does not
                    # link identities whose email a provider hasn't verified, so
                    # this can be someone else: never move the account to it.
                    # Merging accounts is a verified, manual support process.
                    logger.warning(
                        "Sign-in refused: email belongs to an account with another identity",
                        user_id=str(user.id),
                    )
                    _security_alert(
                        "Sign-in refused: email claimed by a different identity", user.id
                    )
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "An account with this email already exists and uses a different sign-in method. "
                            "Sign in the way you did before, or contact support to link them."
                        ),
                    )
                # Rows created before the account's first Supabase sign-in.
                user.auth_subject = identity.user_id
                await self.user_repo.db.flush()
                return user

        # Role is decided by this app (default ENGINEER, changed only through
        # its own endpoints), never read from the identity provider's token.
        created = await self.user_repo.create(
            UserCreate(
                auth_subject=identity.user_id,
                email=identity.email or f"{identity.user_id}@users.remoteaiplatform.invalid",
                # Never derive a public display name from the email address;
                # use the provider's name, else the sign-up flow sets it next.
                full_name=identity.display_name or PLACEHOLDER_NAME,
                role=UserRole.ENGINEER,
                is_active=True,
            )
        )
        await _record_signup(
            self.user_repo.db, created.id, "supabase", identity, self.user_repo.referred, self.touch
        )
        return created

    async def _user_for_linked_identity(self, identity: SupabaseIdentity) -> User:
        """Identity from an allow-listed extra issuer (dual validation).

        Order: an already linked (provider, subject) wins; otherwise a verified
        email matching an existing account links to it (the Supabase subject is
        never overwritten); otherwise a new account is created. An unverified
        email never links to anyone else's account.
        """
        db = self.user_repo.db
        if await db.get(DeletedIdentity, identity_hash(identity.user_id, identity.provider)):
            raise HTTPException(status_code=401, detail="This account was deleted. Sign up again.")
        linked = (
            await db.execute(
                select(UserIdentity).where(
                    UserIdentity.provider == identity.provider,
                    UserIdentity.subject == identity.user_id,
                )
            )
        ).scalar_one_or_none()
        if linked is not None:
            user = await self.user_repo.get_by_id(linked.user_id)
            if user is not None:
                if is_placeholder_name(user.full_name):
                    await _fill_provider_name(user, identity)
                return user
        prefill: dict[str, str] = {}
        if identity.verify_email_with_provider:
            # WorkOS access tokens carry no email: ask WorkOS, once, before linking.
            identity, prefill = await _workos_verified_identity(identity)
        user = None
        if identity.email:
            user = await self.user_repo.get_by_email(identity.email)
            if user is not None and not identity.email_verified:
                # Someone else's account must never be reachable through an
                # unverified email claim; merging is a manual support process.
                _security_alert("Sign-in refused: unverified email matches an account", user.id)
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "An account with this email already exists. Verify the email with your "
                        "sign-in provider or sign in the way you did before."
                    ),
                )
        if identity.email_verified is not True:
            raise HTTPException(
                status_code=409, detail="Verify your email with your sign-in provider."
            )
        if user is None:
            user = await self.user_repo.create(
                UserCreate(
                    auth_subject=None,
                    email=identity.email
                    or f"{identity.provider}-{identity.user_id}@users.remoteaiplatform.invalid",
                    full_name=prefill.get("full_name", PLACEHOLDER_NAME),
                    avatar_url=prefill.get("avatar_url"),
                    role=UserRole.ENGINEER,
                    is_active=True,
                )
            )
            await _record_signup(
                db, user.id, identity.provider, identity, self.user_repo.referred, self.touch
            )
            logger.info("Account created from extra issuer", provider=identity.provider)
        else:
            await _fill_placeholder_name(db, user, prefill.get("full_name"))
            logger.info(
                "Extra-issuer identity linked by verified email",
                provider=identity.provider,
                user_id=str(user.id),
            )
        db.add(
            UserIdentity(
                user_id=user.id,
                provider=identity.provider,
                subject=identity.user_id,
                email=identity.email,
            )
        )
        await db.flush()
        return user


# Subjects already looked up in this process (so a nameless profile costs one
# WorkOS call per process, not one per request).
_NAME_LOOKUPS_TRIED: set[str] = set()


async def _fill_provider_name(user: User, identity: SupabaseIdentity) -> None:
    """An account still called "Member": take the provider's name (WorkOS
    first/last name). Only ever fills a
    placeholder; a name the person set is never changed."""
    name: str | None = None
    if identity.user_id in _NAME_LOOKUPS_TRIED:
        return
    _NAME_LOOKUPS_TRIED.add(identity.user_id)
    if identity.provider == "workos" and workos_client.is_configured():
        try:
            name = _profile_prefill(await workos_client.get_user(identity.user_id)).get("full_name")
        except workos_client.PROVIDER_ERRORS as exc:
            logger.info("WorkOS profile lookup for display name failed", error=type(exc).__name__)
        except Exception:  # noqa: BLE001 - best effort; sign-in must not fail on this
            logger.exception("WorkOS profile lookup for display name raised an unexpected error")
    if name:
        user.full_name = name


def _security_alert(title: str, user_id: object) -> None:
    from app.services import slack

    slack.notify(
        "security",
        f":warning: {title}",
        event="security.identity_conflict",
        dedup_key=f"identity-conflict:{user_id}",
        fields={"user_id": str(user_id)},
    )
