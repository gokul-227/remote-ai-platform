"""
Profile images: a cover on the member's profile and an uploaded profile photo.

Both are files the member uploaded through Files (/files/upload: same size, type
and quota limits). The file itself stays private. A profile stores only its id;
the image is reached through a redirect route that re-checks, on every request,
that the file is an untrashed raster image owned by that member, and (for the
cover) that the profile is public. Anything else is a 404, so choosing an image
never makes other private files reachable. Same design as post images
(app/domains/social/images.py).
"""

import uuid

from fastapi import HTTPException, status
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.storage import generate_presigned_url
from app.domains.files.models import KIND_FILE, FileNode
from app.domains.social.images import POST_IMAGE_MIMES

IMAGE_TTL = 300  # seconds a signed image link lives


def _api(path: str) -> str:
    return f"{settings.API_URL.rstrip('/')}/api/v1{path}"


def cover_url(profile_id: uuid.UUID, file_id: uuid.UUID | None) -> str | None:
    """Public URL of a profile cover. The file id in the query busts caches when it changes."""
    return _api(f"/engineers/{profile_id}/cover?v={str(file_id)[:8]}") if file_id else None


def photo_url(user_id: uuid.UUID, file_id: uuid.UUID) -> str:
    return _api(f"/auth/users/{user_id}/photo?v={str(file_id)[:8]}")


def usable(node: FileNode | None, owner_id: uuid.UUID) -> bool:
    return (
        node is not None
        and node.owner_id == owner_id
        and node.kind == KIND_FILE
        and node.trashed_at is None
        and bool(node.object_key)
        and (node.mime or "") in POST_IMAGE_MIMES
    )


async def check_own_image(db: AsyncSession, file_id: uuid.UUID, user_id: uuid.UUID) -> None:
    if not usable(await db.get(FileNode, file_id), user_id):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Choose one of your own uploaded JPEG, PNG, GIF or WebP images",
        )


async def redirect_to(
    db: AsyncSession, file_id: uuid.UUID | None, owner_id: uuid.UUID
) -> RedirectResponse:
    node = await db.get(FileNode, file_id) if file_id else None
    url = (
        generate_presigned_url(
            settings.FILES_BUCKET, node.object_key, expires_hours=IMAGE_TTL / 3600
        )
        if node is not None and usable(node, owner_id) and node.object_key
        else None
    )
    if not url:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")
    # Cache the redirect for less than the signed link lives.
    return RedirectResponse(
        url, status_code=status.HTTP_302_FOUND, headers={"Cache-Control": "public, max-age=240"}
    )
