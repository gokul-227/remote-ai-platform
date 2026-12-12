"""Response schemas for job applications (A-15: an explicit contract instead of serialised rows).

The fields are exactly what these endpoints returned before, so clients are unaffected; a column
added to `job_applications` later is no longer sent to anyone until it is added here on purpose.
"""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class ApplicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    job_id: uuid.UUID
    status: str
    cover_note: str | None = None
    answers: list[dict[str, Any]] = []
    attachment_ids: list[str] = []
    invite_expires_at: datetime | None = None
    decline_reason: str | None = None
    revised_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
