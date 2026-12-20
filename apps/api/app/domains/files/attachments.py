"""Files remains the authority for communication attachment access."""
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User
from app.domains.files.access import effective_roles
from app.domains.files.models import FileNode


async def accessible_file(db: AsyncSession, node_id: uuid.UUID, user: User) -> FileNode | None:
    return (await accessible_files(db, {node_id}, user)).get(node_id)


async def accessible_files(
    db: AsyncSession, ids: set[uuid.UUID], user: User
) -> dict[uuid.UUID, FileNode]:
    if not ids:
        return {}
    nodes = list(await db.scalars(select(FileNode).where(
        FileNode.id.in_(ids), FileNode.kind == "file", FileNode.object_key.is_not(None)
    )))
    roles = await effective_roles(db, nodes, user, exclude_trash=True)
    return {n.id: n for n in nodes if n.object_key and roles[n.id]}
