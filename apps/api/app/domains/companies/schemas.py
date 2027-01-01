"""
Pydantic schemas for Company domain.
"""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.schemas import HttpUrlIn


class CompanyProfileBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    website: str | None = None
    logo_url: str | None = None
    description: str | None = None
    industry: str | None = Field(None, max_length=255)
    company_size: str | None = Field(None, max_length=50)
    location: str | None = Field(None, max_length=255)
    country: str | None = None
    hiring_status: str | None = "actively_hiring"
    tech_stack: list[str] = []


class CompanyProfileCreate(CompanyProfileBase):
    website: HttpUrlIn = None
    logo_url: HttpUrlIn = None


class CompanyProfileUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=255)
    website: HttpUrlIn = None
    logo_url: HttpUrlIn = None
    description: str | None = None
    industry: str | None = None
    company_size: str | None = None
    location: str | None = None
    country: str | None = None
    hiring_status: str | None = None
    tech_stack: list[str] | None = None


class CompanyProfileResponse(CompanyProfileBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    # A member's private workspace (boards), not an organisation for hiring (RAP-F-021 switcher).
    is_personal: bool = False
    is_verified: bool
    # RAP-F-047: the domain whose control was proven, shown only while it is the website's domain.
    domain_method: str | None = None
    verified_domain: str | None = None
    domain_verified_at: datetime | None = None
    # Directory listings only: follower count, and whether the viewer follows the page.
    follower_count: int | None = None
    is_following: bool | None = None
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def _badge_only_for_the_website(self) -> "CompanyProfileResponse":
        from app.domains.companies.domain_verification import fresh, normalise_domain

        site = normalise_domain(self.website or "")
        verified = self.verified_domain
        if not verified or not site or not fresh(self.domain_verified_at, self.domain_method) or not (
            site == verified or site.endswith(f".{verified}")
        ):
            self.domain_method = None
            self.verified_domain = None
            self.domain_verified_at = None
        return self


class CompanyFollowState(BaseModel):
    """Follow state of a company page for the viewer, and its follower count."""

    company_id: uuid.UUID
    following: bool
    followers: int


class HiringOrganisation(BaseModel):
    id: uuid.UUID
    name: str


class HiringSummary(BaseModel):
    """Home's hiring tile. `organisation` is null when the member cannot hire for one."""

    organisation: HiringOrganisation | None = None
    open_jobs: int = 0
    new_applicants: int = 0
