"""
Authentication routes.

Sign-in, sign-up, password-less codes, OAuth and token refresh all happen in
Supabase Auth; this router only exposes the signed-in user's own record,
their role choice, and session revocation.
"""

import secrets
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Response, status
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.logging import get_logger
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.erasure import erase_account
from app.domains.auth.export import build_export, export_generated_at
from app.domains.auth.models import MemberReferral, User, UserRole
from app.domains.auth.repository import UserRepository
from app.domains.auth.retention import records_to_keep
from app.domains.auth.schemas import AIUsageOut, MessageOut, UserResponse, UserUpdate
from app.domains.engineers.images import check_own_image, photo_url, redirect_to
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.schemas import ImageChoice
from app.services.ai.metering import current_ai_actor, usage_summary

router = APIRouter(prefix="/auth", tags=["Authentication"])
logger = get_logger("auth.router")


@router.post("/logout-all", response_model=MessageOut)
async def logout_all_sessions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Reject every access token issued so far, on every device.

    Refresh tokens are held by the identity provider: the client must also
    call Supabase's global sign-out so no new access token can be minted.
    """
    current_user.sessions_revoked_at = datetime.now(UTC)
    await record_audit_event(
        db=db,
        action="LOGOUT_ALL_SESSIONS",
        resource_type="USER",
        resource_id=str(current_user.id),
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        payload={},
    )
    await db.commit()
    return {"message": "All active sessions have been successfully revoked."}


@router.get("/me/ai-usage", response_model=AIUsageOut)
async def my_ai_usage(current_user: User = Depends(get_current_user)) -> dict[str, Any]:
    """AI calls used this week and the weekly allowance (null = unlimited), AI
    credit pack tokens left, and this month's tokens for reference."""
    actor = current_ai_actor()
    assert actor is not None  # set by get_current_user
    return await usage_summary(actor)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(current_user: User = Depends(get_current_user)) -> None:
    """Acknowledge sign-out. The session itself is ended client-side with Supabase."""
    return None


@router.get("/me", response_model=UserResponse)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    """Return currently authenticated user information, and whether they have a professional profile."""
    profile_id = await db.scalar(
        select(EngineerProfile.id).where(EngineerProfile.user_id == current_user.id)
    )
    return UserResponse.model_validate(current_user).model_copy(
        update={"has_professional_profile": profile_id is not None}
    )


@router.patch("/role", response_model=UserResponse)
async def update_role(
    role: UserRole,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    """Update current user role during onboarding choice (ENGINEER or COMPANY only)."""
    if role == UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Cannot self-assign admin role"
        )
    repo = UserRepository(db)
    updated_user = await repo.update(current_user, UserUpdate(role=role))
    await record_audit_event(
        db=db,
        action="ROLE_SWITCHED",
        resource_type="USER",
        resource_id=str(current_user.id),
        actor_id=current_user.id,
        actor_role=role.value,
        payload={"new_role": role.value},
    )
    await db.commit()
    return UserResponse.model_validate(updated_user)


@router.patch("/me", response_model=UserResponse)
async def update_me(
    full_name: str | None = Body(None, embed=True, min_length=1, max_length=255),
    listed_in_directory: bool | None = Body(None, embed=True),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    """Update the current user's own display name and whether other members see them listed.

    Deliberately narrow — email/phone/avatar changes are not implemented
    (no verification flow, storage integration, or phone column exist yet),
    so this endpoint only accepts what's actually safe to change instantly.
    """
    if full_name is None and listed_in_directory is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Nothing to update")
    if listed_in_directory is not None:
        current_user.listed_in_directory = listed_in_directory
    repo = UserRepository(db)
    updated_user = await repo.update(current_user, UserUpdate(full_name=full_name) if full_name else UserUpdate())
    await db.commit()
    return UserResponse.model_validate(updated_user)


@router.put("/me/photo", response_model=UserResponse)
async def set_my_photo(
    data: ImageChoice,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    """Choose one of your own uploaded images as your profile photo, or remove it.

    Removing it clears the photo entirely (the one from your sign-in provider is not kept).
    """
    if data.file_id is not None:
        await check_own_image(db, data.file_id, current_user.id)
        current_user.avatar_file_id = data.file_id
        current_user.avatar_url = photo_url(current_user.id, data.file_id)
    else:
        current_user.avatar_file_id = None
        current_user.avatar_url = None
    await db.commit()
    await db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@router.get(
    "/users/{user_id}/photo",
    response_class=RedirectResponse,
    status_code=status.HTTP_302_FOUND,
    summary="A member's uploaded profile photo (redirects to a short-lived signed link)",
)
async def user_photo(user_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> RedirectResponse:
    """No sign-in, like provider photos: served only for active members' own uploaded images."""
    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")
    return await redirect_to(db, user.avatar_file_id, user.id)


@router.get("/me/export")
async def export_my_data(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JSONResponse:
    """Everything stored about the signed-in user (GDPR access and portability).

    What is included, and why some columns and tables are not, is defined in
    app/domains/auth/export.py.
    """
    data: dict[str, object] = {
        "exported_at": export_generated_at(),
        "account": UserResponse.model_validate(current_user).model_dump(mode="json"),
        **await build_export(db, current_user),
    }
    await record_audit_event(
        db=db,
        action="DATA_EXPORTED",
        resource_type="USER",
        resource_id=str(current_user.id),
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        payload={},
    )
    await db.commit()
    return JSONResponse(
        data,
        headers={"Content-Disposition": 'attachment; filename="remote-ai-platform-data.json"'},
    )


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_my_account(
    confirm: str = Body(..., embed=True),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Permanently delete the signed-in user's account and data (GDPR erasure).

    Every foreign key to users.id cascades, so the profile, applications,
    messages sent, posts, saved jobs and so on go with the account. The
    stored resume file is removed from object storage first.
    """
    if confirm != "DELETE":
        raise HTTPException(status_code=422, detail='Type "DELETE" to confirm.')
    if current_user.role == UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator accounts must be removed by another administrator.",
        )
    kept = await records_to_keep(db, current_user.id)
    if kept:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Your account has {' and '.join(kept)} that the other party relies on, so it can't be "
                f"deleted here. Write to {settings.SUPPORT_EMAIL} and we'll close it and remove "
                "everything that doesn't have to be kept."
            ),
        )
    await erase_account(db, current_user)


@router.get("/me/referrals")
async def referrals(
    response: Response,
    skip: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """The viewer's own invite code and the people who joined through it."""
    from app.domains.auth.display import display_name
    from app.domains.network.models import UserBlock

    response.headers["Cache-Control"] = "private, no-store"
    uid = current_user.id
    code = current_user.referral_code
    if not code:
        # Concurrent first reads must return the same link.
        await db.execute(
            update(User).where(User.id == uid, User.referral_code.is_(None))
            .values(referral_code=secrets.token_urlsafe(18))
        )
        code = await db.scalar(select(User.referral_code).where(User.id == uid))
    query = (
        select(User.full_name, User.listed_in_directory)
        .join(MemberReferral, MemberReferral.member_id == User.id)
        .where(
            MemberReferral.inviter_id == uid,
            User.is_active.is_(True),
            User.id.not_in(select(UserBlock.blocked_id).where(UserBlock.blocker_id == uid)),
            User.id.not_in(select(UserBlock.blocker_id).where(UserBlock.blocked_id == uid)),
        )
    )
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    rows = await db.execute(query.order_by(MemberReferral.joined_at.desc(), User.id).offset(skip).limit(20))
    return {
        "code": code,
        "total": total,
        "names": [display_name(name) if listed else "Member" for name, listed in rows],
    }
