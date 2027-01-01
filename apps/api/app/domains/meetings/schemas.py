"""Meetings request/response schemas."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.domains.deliverables.validation import validate_demo_url

MAX_DURATION = timedelta(hours=8)
MAX_PARTICIPANTS = 25


class RecurrenceIn(BaseModel):
    frequency: Literal["DAILY", "WEEKLY"]
    count: int = Field(ge=2, le=12)
    timezone: str = Field(default="UTC", max_length=64)

    @field_validator("timezone")
    @classmethod
    def _timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError("Use an IANA timezone") from exc
        return value


class MeetingCreate(BaseModel):
    recurrence: RecurrenceIn | None = None
    title: str = Field(min_length=1, max_length=255)
    agenda: str | None = Field(default=None, max_length=10_000)
    starts_at: datetime
    ends_at: datetime
    participant_ids: list[uuid.UUID] = Field(default_factory=list, max_length=MAX_PARTICIPANTS)
    contract_id: uuid.UUID | None = None
    # Omit to get a generated Jitsi Meet room.
    external_url: str | None = None
    passcode: str | None = Field(default=None, min_length=6, max_length=64)
    waiting_room: bool = False
    # A call without cameras (Calls > Audio only).
    audio_only: bool = False

    @field_validator("starts_at", "ends_at")
    @classmethod
    def _aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("include a timezone offset (times are stored in UTC)")
        return v.astimezone(UTC)

    @field_validator("external_url")
    @classmethod
    def _https(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        url = validate_demo_url(v)
        if not url.lower().startswith("https://"):
            raise ValueError("meeting links must use https://")
        return url

    @model_validator(mode="after")
    def _window(self) -> "MeetingCreate":
        if self.ends_at <= self.starts_at:
            raise ValueError("the meeting must end after it starts")
        if self.ends_at - self.starts_at > MAX_DURATION:
            raise ValueError("meetings can last at most 8 hours")
        if self.ends_at < datetime.now(UTC):
            raise ValueError("the meeting is already over")
        self.participant_ids = list(dict.fromkeys(self.participant_ids))
        return self


class MeetingRespond(BaseModel):
    response: Literal["ACCEPTED", "DECLINED"]


class ParticipantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: uuid.UUID
    full_name: str | None = None
    response: str
    admission: str = "NONE"


class MeetingResponse(BaseModel):
    id: uuid.UUID
    organizer_id: uuid.UUID
    series_id: uuid.UUID | None = None
    recurrence: str | None = None
    recurrence_timezone: str | None = None
    channel_id: uuid.UUID | None = None
    audio_only: bool = False
    contract_id: uuid.UUID | None
    application_id: uuid.UUID | None = None
    title: str
    agenda: str | None
    starts_at: datetime
    ends_at: datetime
    provider: str
    passcode_required: bool = False
    waiting_room: bool = False
    status: str
    participants: list[ParticipantOut]
    # Lifecycle hint for the UI: UPCOMING, JOINABLE, ENDED, CANCELLED
    phase: str
    created_at: datetime


class JoinLink(BaseModel):
    url: str
    provider: str


class MeetingReschedule(BaseModel):
    scope: Literal["occurrence", "future"] = "occurrence"
    starts_at: datetime
    ends_at: datetime

    @field_validator("starts_at", "ends_at")
    @classmethod
    def _aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("include a timezone offset (times are stored in UTC)")
        return v.astimezone(UTC)

    @model_validator(mode="after")
    def _window(self) -> "MeetingReschedule":
        if self.ends_at <= self.starts_at:
            raise ValueError("the meeting must end after it starts")
        if self.ends_at - self.starts_at > MAX_DURATION:
            raise ValueError("meetings can last at most 8 hours")
        if self.ends_at < datetime.now(UTC):
            raise ValueError("the new time is already over")
        return self


class ParticipantIn(BaseModel):
    user_id: uuid.UUID


class MeetingSecurity(BaseModel):
    passcode: str | None = Field(default=None, min_length=6, max_length=64)
    waiting_room: bool = False


class AdmissionRequest(BaseModel):
    passcode: str | None = Field(default=None, max_length=64)


class AdmissionDecision(BaseModel):
    admission: Literal["ADMITTED", "DENIED"]


class RecordingOut(BaseModel):
    id: str
    meeting_id: str
    meeting_title: str
    file_id: str
    title: str
    mime: str | None = None
    created_at: datetime
    organizer_id: str
    availability: str


class SignalSentOut(BaseModel):
    id: int


class SignalOut(BaseModel):
    id: int
    kind: str
    from_user_id: str
    from_name: str | None = None
    payload: dict[str, Any] | None = None


class SignalsOut(BaseModel):
    signals: list[SignalOut]
    cursor: int
    # WebRTC RTCIceServer entries, passed to the browser as-is (STUN entries carry no credentials).
    ice_servers: list[dict[str, Any]]


class AdmissionOut(BaseModel):
    admission: str
