"""
Pydantic schemas for Admin Domain.
"""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.domains.auth.models import UserRole


class PlatformStatsResponse(BaseModel):
    total_users: int
    total_engineers: int
    total_companies: int
    total_jobs: int
    total_active_jobs: int
    total_matches: int
    job_sources_breakdown: dict[str, int]
    system_health: str = "HEALTHY"


class UserStatusUpdate(BaseModel):
    is_active: bool
    # Why staff took the action; recorded in the audit trail. The admin app always sends it.
    reason: str | None = Field(default=None, max_length=500)


class UserRoleUpdate(BaseModel):
    role: UserRole
    reason: str | None = Field(default=None, max_length=500)


class SessionRevoke(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class JobStatusUpdate(BaseModel):
    is_active: bool
    # Why staff took the action; recorded in the audit trail. The admin app always sends it.
    reason: str | None = Field(default=None, max_length=500)


class ActivityLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID | None = None
    action: str
    entity_type: str | None = None
    entity_id: str | None = None
    details: dict[str, Any]
    created_at: datetime


class ApiSyncLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source: str
    jobs_fetched: int
    jobs_inserted: int
    jobs_updated: int
    status: str
    error_message: str | None = None
    duration_ms: int
    created_at: datetime


class AIUsageStatsResponse(BaseModel):
    total_calls: int
    total_prompt_tokens: int
    total_completion_tokens: int
    total_tokens: int
    estimated_cost_usd: float
    model_breakdown: dict[str, int]
    feature_breakdown: dict[str, int]
    failed_calls: int = 0
    calls_24h: int = 0
    tokens_24h: int = 0
    tokens_today: int = 0
    tokens_this_month: int = 0
    # The limits in force (settings), so the console can show use against them.
    global_daily_tokens: int = 0
    free_calls_per_week: int = 0


class ServiceHealthStatus(BaseModel):
    service: str
    status: str  # OPERATIONAL, DEGRADED, DOWN
    latency_ms: float | None = None
    details: str | None = None


class SystemHealthDetailResponse(BaseModel):
    overall_status: str
    services: list[ServiceHealthStatus]
    timestamp: datetime


class FeatureFlagsResponse(BaseModel):
    flags: dict[str, bool]


class DisputeResolveRequest(BaseModel):
    decision: str  # RELEASE_TO_WORKER, REFUND_TO_CLIENT, SPLIT
    worker_amount: float | None = None
    client_amount: float | None = None
    resolution_notes: str


class AuditEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    actor_id: uuid.UUID | None = None
    actor_role: str | None = None
    action: str
    resource_type: str
    resource_id: str | None = None
    ip_address: str | None = None
    user_agent: str | None = None
    payload: dict[str, Any]
    created_at: datetime
    # Looked up for display: who acted, and the account acted on (user resources only).
    actor_name: str | None = None
    actor_email: str | None = None
    resource_label: str | None = None
