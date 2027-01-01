"""
API Router for Analytics Domain — first-party activation funnel tracking.

Two endpoints only:
  - POST /analytics/events         public ingestion, optional auth
  - GET  /analytics/events/summary admin-only funnel visibility

No third-party analytics vendor is involved; events are stored in this
app's own database (see `app/domains/analytics/models.py`).
"""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crawlers import is_known_crawler
from app.core.database import get_db
from app.domains.analytics.repository import AnalyticsRepository
from app.domains.analytics.schemas import (
    EVENT_NAMES,
    AnalyticsEventCreate,
    AnalyticsEventResponse,
    AnalyticsSummaryResponse,
)
from app.domains.analytics.service import AnalyticsService
from app.domains.analytics.views import visitor_key
from app.domains.auth.dependencies import get_optional_user, require_role
from app.domains.auth.models import User, UserRole

router = APIRouter(prefix="/analytics", tags=["Analytics"])


async def get_analytics_service(db: AsyncSession = Depends(get_db)) -> AnalyticsService:
    return AnalyticsService(AnalyticsRepository(db))


@router.post(
    "/events",
    response_model=AnalyticsEventResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_event(
    data: AnalyticsEventCreate,
    request: Request,
    current_user: User | None = Depends(get_optional_user),
    service: AnalyticsService = Depends(get_analytics_service),
) -> AnalyticsEventResponse:
    """Ingest a single funnel event.

    `user_id` is never accepted from the client — it is derived solely from
    the bearer token (null for unauthenticated visitors), so a caller cannot
    attribute events to another user's account.
    """
    if data.event_name == "signup_completed":
        raise HTTPException(status_code=422, detail="Server event")
    if data.event_name not in EVENT_NAMES:
        await service.record_event(data.event_name, None)  # Raises the usual 422.
    if current_user is None and is_known_crawler(request.headers.get("user-agent")):
        # A crawler that rendered the page is not a person: acknowledged, not recorded (F065).
        return AnalyticsEventResponse(
            id=uuid.uuid4(), event_name=data.event_name, user_id=None, properties={},
            created_at=datetime.now(UTC),
        )
    event = await service.record_event(
        event_name=data.event_name,
        user_id=current_user.id if current_user else None,
        properties=data.properties,
        visitor_key=None if current_user else visitor_key(request, datetime.now(UTC).date()),
    )
    return AnalyticsEventResponse.model_validate(event)


@router.get("/events/summary", response_model=AnalyticsSummaryResponse)
async def get_events_summary(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    service: AnalyticsService = Depends(get_analytics_service),
) -> AnalyticsSummaryResponse:
    """Event counts grouped by event_name and calendar day (Admin only).

    A minimal, first-party substitute for a BI dashboard: enough to see
    where users drop off in the activation funnel without a third-party
    analytics vendor.
    """
    return await service.get_funnel_summary()
