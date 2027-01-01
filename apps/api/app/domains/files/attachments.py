"""Files remains the authority for communication attachment access."""
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User
from app.domains.files.access import effective_roles
from app.domains.files.models import ROLE_RANK, FileNode, FileShare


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


async def share_for_viewing(
    db: AsyncSession,
    nodes: list[FileNode],
    sender: User,
    *,
    user_ids: list[uuid.UUID] | None = None,
    project_id: uuid.UUID | None = None,
) -> None:
    """Let the people a file was sent to open it: a view-only grant in Files.

    Only files the sender may share (owner or editor) get a grant, and existing grants are
    kept as they are, so a sender can still take access back in Files later.
    """
    if not nodes:
        return
    roles = await effective_roles(db, nodes, sender, exclude_trash=True)
    shareable = [n for n in nodes if ROLE_RANK.get(roles.get(n.id) or "", 0) >= ROLE_RANK["editor"]]
    if not shareable:
        return
    targets = [("project", project_id)] if project_id else [("user", u) for u in dict.fromkeys(user_ids or [])]
    existing = {
        (s.node_id, s.principal_type, s.principal_id)
        for s in await db.scalars(select(FileShare).where(
            FileShare.node_id.in_([n.id for n in shareable]), FileShare.token.is_(None)
        ))
    }
    for node in shareable:
        for kind, pid in targets:
            if pid is None or (kind == "user" and pid in (node.owner_id, sender.id)):
                continue
            if (node.id, kind, pid) in existing:
                continue
            db.add(FileShare(node_id=node.id, principal_type=kind, principal_id=pid, role="viewer", created_by=sender.id))
    await db.flush()
