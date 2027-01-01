"""
Pydantic schemas for Job Post domain.
"""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.schemas import unique_skills


class JobPostBase(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    description: str
    # Optional at the request layer: company-posted jobs have this derived
    # server-side from the caller's CompanyProfile (see jobs/router.py create_job).
    # Aggregator/demo-seeded jobs always pass it explicitly. JobService.create_job
    # rejects a request where it's still missing after that derivation.
    company_name: str | None = Field(default=None, max_length=255)
    company_logo: str | None = None
    location: str | None = None
    is_remote: bool | None = None
    # "unspecified" / None when the source doesn't say; never guessed.
    job_type: str = "unspecified"
    experience_level: str | None = None
    budget_min: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    budget_max: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    timeline: str | None = None
    remote_preference: str | None = None
    salary_min: float | None = None
    salary_max: float | None = None
    # year | month | hour | project; None when the source doesn't say.
    salary_period: str | None = Field(default=None, pattern="^(year|month|week|day|hour|project)$")
    currency: str = "USD"
    skills: list[str] = []
    external_url: str | None = None
    ai_analysis: dict[str, Any] | None = None

    _unique_skills = field_validator("skills")(classmethod(lambda cls, v: unique_skills(v)))


class JobFilterFields(BaseModel):
    """Structured search-filter fields (derive.py). On create, values a source
    states go here and win over text heuristics; None means unknown."""

    workplace_type: str | None = Field(default=None, pattern="^(remote|hybrid|onsite)$")
    seniority: str | None = Field(
        default=None, pattern="^(internship|entry|associate|mid_senior|director|executive)$"
    )
    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    region: str | None = None
    tz_min: int | None = None
    tz_max: int | None = None
    industry: str | None = None
    job_function: str | None = None
    visa_sponsorship: bool | None = None
    language: str | None = None
    city: str | None = Field(default=None, max_length=80)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    # Pay annualised in the posting's own currency (derive.yearly); set on import.
    salary_min_yearly: float | None = None
    salary_max_yearly: float | None = None
    # Benefit codes (derive.BENEFITS); None = not stated by the source.
    benefits: list[str] | None = None
    # Filter fields filled from text heuristics, not a structured source value.
    derived_fields: list[str] | None = None


QUESTION_TYPES = ("text", "choice", "number", "yes_no", "file")
MAX_FILE_QUESTIONS = 2


class ScreeningQuestion(BaseModel):
    """A question the organisation asks every applicant (answered on apply).

    RAP-F-058 types: text (the default, as before), choice (one of 2-10 options), number (optionally
    between min_value and max_value), yes_no, and file (one of the applicant's own files)."""

    id: str = Field(min_length=1, max_length=20, pattern=r"^[A-Za-z0-9_-]+$")
    question: str = Field(min_length=3, max_length=300)
    required: bool = True
    type: Literal["text", "choice", "number", "yes_no", "file"] = "text"
    options: list[str] = Field(default_factory=list, max_length=10)
    min_value: float | None = None
    max_value: float | None = None

    @model_validator(mode="after")
    def _by_type(self) -> "ScreeningQuestion":
        if self.type == "choice":
            opts = [" ".join(o.split())[:80] for o in self.options]
            if len(opts) < 2 or any(not o for o in opts):
                raise ValueError("A choice question needs 2 to 10 options")
            if len({o.lower() for o in opts}) != len(opts):
                raise ValueError("Choice options must be different")
            self.options = opts
        elif self.options:
            raise ValueError("Only choice questions have options")
        if self.type != "number" and (self.min_value is not None or self.max_value is not None):
            raise ValueError("Only number questions have a range")
        if self.min_value is not None and self.max_value is not None and self.min_value > self.max_value:
            raise ValueError("The smallest number is above the largest")
        return self


def _check_questions(v: list[ScreeningQuestion] | None) -> list[ScreeningQuestion] | None:
    if v is None:
        return v
    if len(v) > 5:
        raise ValueError("At most 5 screening questions")
    if len({q.id for q in v}) != len(v):
        raise ValueError("Screening question ids must be unique")
    if sum(q.type == "file" for q in v) > MAX_FILE_QUESTIONS:
        raise ValueError(f"At most {MAX_FILE_QUESTIONS} file questions")
    return v


class JobPostCreate(JobPostBase, JobFilterFields):
    company_id: uuid.UUID | None = None
    external_id: str | None = None
    source: str = "DIRECT"
    # When the source says it was posted; None means "first seen now".
    posted_at: datetime | None = None
    # Cross-source identity (normalized title + company + location); set on import.
    dedup_key: str | None = None
    screening_questions: list[ScreeningQuestion] = Field(default_factory=list)

    _questions = field_validator("screening_questions")(
        classmethod(lambda cls, v: _check_questions(v))
    )


class JobPostUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    company_name: str | None = None
    company_logo: str | None = None
    location: str | None = None
    is_remote: bool | None = None
    job_type: str | None = None
    experience_level: str | None = None
    budget_min: float | None = None
    budget_max: float | None = None
    timeline: str | None = None
    remote_preference: str | None = None
    salary_min: float | None = None
    salary_max: float | None = None
    salary_period: str | None = Field(default=None, pattern="^(year|month|hour|project)$")
    currency: str | None = None
    skills: list[str] | None = None
    external_url: str | None = None
    is_active: bool | None = None
    screening_questions: list[ScreeningQuestion] | None = None

    _unique_skills = field_validator("skills")(classmethod(lambda cls, v: unique_skills(v)))
    _questions = field_validator("screening_questions")(
        classmethod(lambda cls, v: _check_questions(v))
    )


class JobPostResponse(JobPostBase, JobFilterFields):
    # Imported titles can be one character (e.g. "R"); input rules must not break reading them.
    title: str = Field(..., max_length=255)
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    screening_questions: list[ScreeningQuestion] = Field(default_factory=list)
    company_id: uuid.UUID | None = None
    slug: str
    external_id: str | None = None
    source: str
    is_active: bool
    posted_at: datetime
    source_recent: bool = False
    # Set when an imported listing's source stopped listing it.
    expired_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    budget_min: float | None = None
    budget_max: float | None = None
    timeline: str | None = None
    remote_preference: str | None = None
    ai_analysis: dict[str, Any] | None = None
    # Applications received through this platform (internal apply only).
    applicant_count: int = 0
    # Paid, always-labelled placements on this job: "featured", "urgent".
    promotions: list[str] = []
    # RAP-F-046: HELD (hidden until our team reviews it) or REMOVED (taken down after review). Such
    # jobs are visible only to their organisation and staff; a cleared job shows nothing here.
    risk_status: str | None = None

    @field_validator("risk_status")
    @classmethod
    def _only_review_states(cls, v: str | None) -> str | None:
        return v if v in {"HELD", "REMOVED"} else None


class JobSearchQuery(BaseModel):
    """Every job-search filter. Lists match any of their values (OR within a
    filter, AND across filters). Unknown (NULL) values never match a filter."""

    training: bool | None = None
    query: str | None = None
    skills: list[str] | None = None
    is_remote: bool | None = True
    job_type: list[str] | None = None
    experience_level: str | None = None
    min_salary: float | None = None
    max_salary: float | None = None
    salary_currency: str | None = None
    salary_period: str | None = None
    source: list[str] | None = None
    company_id: uuid.UUID | None = None
    location: str | None = None
    employer: str | None = None
    workplace: list[str] | None = None
    seniority: list[str] | None = None
    country: list[str] | None = None
    region: list[str] | None = None
    industry: list[str] | None = None
    job_function: list[str] | None = None
    language: list[str] | None = None
    company: list[str] | None = None
    posted_within: str | None = None
    has_salary: bool | None = None
    apply: str | None = None
    visa_sponsorship: bool | None = None
    tz: int | None = None
    hours: str | None = None
    open_to: str | None = None
    verified: bool | None = None
    city: list[str] | None = None
    title: list[str] | None = None
    near_lat: float | None = None
    near_lng: float | None = None
    radius_km: float | None = None
    min_salary_yearly: float | None = None
    benefits: list[str] | None = None
    easy_apply: bool | None = None
    few_applicants: bool | None = None
    in_network: bool | None = None
    # Set by the router from the signed-in user (in_network filter/facet).
    network_user_id: uuid.UUID | None = None
    diverse: bool = False
    sort: str = "recent"
    skip: int = 0
    limit: int = 20
    # Keyset cursor for sort=recent ("<posted_at ISO>,<id>" of the last job seen):
    # deep pages without OFFSET (X-Next-Cursor on the response).
    after: str | None = None

    def filters(self) -> dict[str, Any]:
        """The filter fields, as the repository's search/count/facets take them."""
        return self.model_dump(exclude=PAGING)


PAGING = {"skip", "limit", "sort", "after", "diverse"}


class FacetValue(BaseModel):
    value: str | bool
    count: int


class JobFacets(BaseModel):
    total_capped: bool = False
    total: int
    facets: dict[str, list[FacetValue]]


class JobSitemapEntry(BaseModel):
    """Just enough for a sitemap URL: no title or description (SEO-01)."""

    id: uuid.UUID
    posted_at: datetime
    updated_at: datetime


class LandingCompany(BaseModel):
    name: str
    count: int


class LandingSalary(BaseModel):
    """Pay published by matching jobs, in their most common currency and period."""

    currency: str
    period: str
    count: int
    low: float
    median: float
    high: float


class LandingSeniorityPay(LandingSalary):
    seniority: str


class LandingSkill(BaseModel):
    name: str
    count: int


class LandingFacet(BaseModel):
    name: str
    count: int


class JobLandingStats(BaseModel):
    """Aggregates behind a public landing page's intro text (all from real rows)."""

    total: int
    # True when `total` is the count cap: "at least this many", never an exact figure.
    total_capped: bool = False
    # Only the remote jobs among them: what a page titled "Remote ... jobs" may claim.
    remote_total: int | None = None
    remote_total_capped: bool = False
    new_last_7_days: int
    new_last_7_days_capped: bool = False
    top_companies: list[LandingCompany]
    salary: LandingSalary | None = None
    # Published pay per seniority level (same currency/period as `salary`, >= 5 each).
    salary_by_seniority: list[LandingSeniorityPay] = []
    # Skills most often listed by the newest matching jobs.
    top_skills: list[LandingSkill] = []
    # Matching jobs posted in each of the last four weeks, oldest first.
    weekly_new: list[int] = []
    # Newest posting date in the matching set (from the newest-2000 sample).
    latest_posted_at: datetime | None = None
    # Most frequent non-empty locations and UTC time-zone bands in the sample.
    top_locations: list[LandingFacet] = []
    top_timezones: list[LandingFacet] = []
    # Jobs with positive pay + currency + period inside the inspected sample.
    salary_listed_count: int = 0
    salary_sample_size: int = 0


class JobLandingCount(BaseModel):
    total: int
    # True when `total` is the count cap ("at least this many").
    capped: bool = False


class JobEmployer(BaseModel):
    slug: str
    name: str
    count: int
    latest_posted_at: datetime | None = None


class JobAvailability(BaseModel):
    """live | expired | gone: whether the public job page answers 200 or 410."""

    state: str
