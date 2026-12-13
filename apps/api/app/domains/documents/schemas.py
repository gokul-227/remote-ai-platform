"""Document models shared with other domains (the project workspace lists summaries)."""

import uuid
from datetime import datetime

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
