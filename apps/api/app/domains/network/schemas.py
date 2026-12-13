"""Response schemas for connections and conversations (A-15).

Exactly the fields these endpoints returned before; new columns are not sent until added here.
"""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class ConnectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    sender_id: uuid.UUID
    receiver_id: uuid.UUID
    status: str
    created_at: datetime
    updated_at: datetime


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    participant_one_id: uuid.UUID
    participant_two_id: uuid.UUID
    created_at: datetime
    updated_at: datetime


class BlockedOut(BaseModel):
    """Declining a request with "block" blocks the sender instead of returning the connection."""

    user_id: uuid.UUID


class MemberSummary(BaseModel):
    """Public-safe display info for another member (`user_summaries`): never an email address."""

    id: uuid.UUID
    full_name: str | None = None
    display_name: str
    avatar_url: str | None = None
    role: str | None = None
    engineer_profile_id: uuid.UUID | None = None
    headline: str | None = None


class ConnectionWithPeopleOut(ConnectionOut):
    sender: MemberSummary | None = None
    receiver: MemberSummary | None = None


class LastMessageOut(BaseModel):
    content: str
    sender_id: uuid.UUID
    created_at: datetime


class ConversationListOut(ConversationOut):
    other_participant: MemberSummary | None = None
    last_message: LastMessageOut | None = None
    unread_count: int = 0


class CountOut(BaseModel):
    count: int


class MessageAttachmentOut(BaseModel):
    id: uuid.UUID
    name: str
    size: int | None = None
    mime: str | None = None


class MessageOut(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    sender_id: uuid.UUID
    content: str
    is_read: bool
    created_at: datetime
    attachments: list[MessageAttachmentOut] = []


class BlockCreatedOut(BaseModel):
    user_id: str


class SuggestionOut(MemberSummary):
    reasons: list[str] = []


class InviterOut(BaseModel):
    full_name: str | None = None
    display_name: str | None = None
    headline: str | None = None


class InviteResolveOut(BaseModel):
    inviter: InviterOut
