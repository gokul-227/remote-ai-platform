"""Document models shared with other domains (the project workspace lists summaries)."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel


class DocumentSummary(BaseModel):
    id: uuid.UUID
    kind: str
    title: str
    owner_id: uuid.UUID
    project_id: uuid.UUID | None
    contract_id: uuid.UUID | None
    version: int
    updated_at: datetime
    my_role: str
    # Only with ?preview=true: the first few lines, cells or words, enough to draw a small picture of the file.
    preview: dict[str, Any] | None = None


class CanvasOut(BaseModel):
    """The channel's linked document, if the viewer may open it."""

    document: DocumentSummary | None = None
    linked: bool
