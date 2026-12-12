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
