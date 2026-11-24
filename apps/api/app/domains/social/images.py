"""
Post images uploaded through Files (/files/upload: same size, type and quota limits).

A post stores `image_file_id`; the file itself stays private. The only way to
reach it is GET /social/posts/{id}/image, which redirects to a short-lived
signed link and only while the post is PUBLIC, its author active and the file
an untrashed raster image owned by the post's author. Anything else is a 404,
so attaching never makes other private files reachable.
"""

import uuid

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.domains.files.models import KIND_FILE, FileNode
from app.domains.social.models import Post

# Raster formats only: SVG can carry script, so it is never served for posts.
POST_IMAGE_MIMES = frozenset({"image/jpeg", "image/png", "image/gif", "image/webp"})


def post_image_url(post: Post) -> str | None:
    """Public URL of the post's image: the redirect route for uploads, else the legacy link."""
    if post.image_file_id is not None:
        return f"{settings.API_URL.rstrip('/')}/api/v1/social/posts/{post.id}/image"
    return post.image_url


def _usable(node: FileNode | None, owner_id: uuid.UUID) -> bool:
    return (
        node is not None
        and node.owner_id == owner_id
        and node.kind == KIND_FILE
        and node.trashed_at is None
        and bool(node.object_key)
        and (node.mime or "") in POST_IMAGE_MIMES
    )


async def check_attachable(
    db: AsyncSession, file_id: uuid.UUID, user_id: uuid.UUID, visibility: str
) -> None:
    """The member's own uploaded image, on a PUBLIC post (images are served without sign-in)."""
    if visibility != "PUBLIC":
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Images can only be attached to public posts"
        )
    if not _usable(await db.get(FileNode, file_id), user_id):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Attach one of your own uploaded JPEG, PNG, GIF or WebP images",
        )


async def servable_image(db: AsyncSession, post: Post) -> FileNode | None:
    if post.visibility != "PUBLIC" or post.image_file_id is None:
        return None
    node = await db.get(FileNode, post.image_file_id)
    return node if node is not None and _usable(node, post.author_id) else None
