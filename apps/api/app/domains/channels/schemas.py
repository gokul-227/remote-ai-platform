"""Channel models shared with other domains (the project workspace lists channels)."""

import uuid
from datetime import datetime

from pydantic import BaseModel


class ChannelOut(BaseModel):
    id: uuid.UUID
    kind: str
    name: str
    topic: str | None
    project_id: uuid.UUID | None
    owner_id: uuid.UUID
    muted: bool
    notify_level: str
    unread: int
    # Newest message in the channel, or when it was created; the app opens the most recent channel.
    last_activity_at: datetime | None = None


class ChannelMembershipOut(BaseModel):
    channel_id: str
    user_id: str
    active: bool
