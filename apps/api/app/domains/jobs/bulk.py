"""Bulk job posting from a CSV file (RAP-F-059).

    POST /jobs/bulk   {"csv": "<file text>", "publish": false}   check every row (preview)
    POST /jobs/bulk   {"csv": "<file text>", "publish": true}    post the valid rows

One row per job; a header row names the columns (case and spaces ignored): title and description are
required; job_type, experience_level, location, salary_min, salary_max, salary_period, currency and
skills (separated by ; or |) are optional. Other columns are listed as ignored. Each row is checked by
the same rules as posting one job, plus: no cell may start with = + @ or a tab/carriage return (spreadsheet
formula injection when the data is exported again), the file is at most 512 KB and 200 rows, and
publishing respects the plan's active job limit row by row (rows beyond it are reported, not posted).
Rows run inline (at most 200, without the per-job AI analysis), each in its own savepoint: a failing row
never undoes the others. Published jobs go through the scam screen like any other post.
"""

import csv
import io
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, ValidationError

from app.core.exceptions import PaymentRequired
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.billing.hiring import require_hiring, require_job_slot
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES
from app.domains.companies.team_log import JOB_POSTED, record_team_activity
from app.domains.jobs.router import get_job_service
from app.domains.jobs.schemas import JobPostCreate
from app.domains.jobs.service import JobService

router = APIRouter(prefix="/jobs", tags=["Jobs"])

MAX_BYTES = 512 * 1024
MAX_ROWS = 200
COLUMNS = (
    "title",
    "description",
    "job_type",
    "experience_level",
    "location",
    "salary_min",
    "salary_max",
    "salary_period",
    "currency",
    "skills",
)
REQUIRED = ("title", "description")
FORMULA_START = ("=", "+", "@", "\t", "\r")
NUMBERS = ("salary_min", "salary_max")


class BulkIn(BaseModel):
    csv: str = Field(min_length=1)
    publish: bool = False


class RowResult(BaseModel):
    row: int  # line number in the file, the header being 1
    title: str | None
    ok: bool
    errors: list[str]
    job_id: str | None = None


class BulkOut(BaseModel):
    published: int
    valid: int
    invalid: int
    ignored_columns: list[str]
    rows: list[RowResult]


def _key(name: str) -> str:
    return "_".join(name.strip().lower().replace("-", " ").split())


def _row_data(cells: dict[str, str]) -> tuple[dict[str, Any], list[str]]:
    errors: list[str] = []
    data: dict[str, Any] = {}
    for col in COLUMNS:
        value = (cells.get(col) or "").strip()
        if not value:
            continue
        if value.startswith(FORMULA_START):
            errors.append(f"{col} starts with {value[0]!r}, which spreadsheets run as a formula")
            continue
        if col in NUMBERS:
            try:
                data[col] = float(value.replace(",", ""))
            except ValueError:
                errors.append(f"{col} is not a number")
        elif col == "skills":
            data[col] = [s.strip() for s in value.replace("|", ";").split(";") if s.strip()][:30]
        elif col == "currency":
            data[col] = value.upper()[:3]
        else:
            data[col] = value
    for col in REQUIRED:
        if col not in data and not any(e.startswith(col) for e in errors):
            errors.append(f"{col} is required")
    return data, errors


def _messages(exc: ValidationError) -> list[str]:
    return [f"{'.'.join(str(p) for p in e['loc']) or 'row'}: {e['msg']}" for e in exc.errors()][:5]


def parse(text: str) -> tuple[list[tuple[int, dict[str, str]]], list[str]]:
    """Rows (with their line numbers) and the ignored column names. Raises 422 for a bad file."""
    if len(text.encode()) > MAX_BYTES:
        raise HTTPException(422, f"The file is larger than {MAX_BYTES // 1024} KB")
    reader = csv.reader(io.StringIO(text.lstrip("\ufeff")))
    try:
        header = next(reader)
    except StopIteration:
        raise HTTPException(422, "The file is empty") from None
    except csv.Error as exc:
        raise HTTPException(422, f"Not a readable CSV file: {exc}") from None
    keys = [_key(h) for h in header]
    missing = [c for c in REQUIRED if c not in keys]
    if missing:
        raise HTTPException(422, "The header row needs the columns: " + ", ".join(missing))
    ignored = sorted(
        {h.strip() for h, k in zip(header, keys, strict=True) if k not in COLUMNS and h.strip()}
    )
    rows: list[tuple[int, dict[str, str]]] = []
    try:
        for cells in reader:
            if not any(c.strip() for c in cells):
                continue
            if len(rows) >= MAX_ROWS:
                raise HTTPException(422, f"At most {MAX_ROWS} jobs per file")
            rows.append(
                (reader.line_num, {k: v for k, v in zip(keys, cells, strict=False) if k in COLUMNS})
            )
    except csv.Error as exc:
        raise HTTPException(422, f"Not a readable CSV file: {exc}") from None
    if not rows:
        raise HTTPException(422, "The file has a header but no jobs")
    return rows, ignored


@router.post("/bulk", response_model=BulkOut)
async def bulk_post(
    body: BulkIn,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    service: JobService = Depends(get_job_service),
) -> BulkOut:
    db = service.repo.db
    company = await resolve_company_for(db, current_user, HIRING_ROLES)
    if company is None:
        raise HTTPException(404, "Company profile required")
    await require_hiring(db, current_user, company)
    rows, ignored = parse(body.csv)

    results: list[RowResult] = []
    published = 0
    for line, cells in rows:
        data, errors = _row_data(cells)
        title = (cells.get("title") or "").strip()[:255] or None
        job_in: JobPostCreate | None = None
        if not errors:
            try:
                job_in = JobPostCreate(
                    **data,
                    company_id=company.id,
                    company_name=company.name,
                    company_logo=company.logo_url,
                    source="DIRECT",
                )
            except ValidationError as exc:
                errors = _messages(exc)
        if errors or job_in is None:
            results.append(RowResult(row=line, title=title, ok=False, errors=errors))
            continue
        if not body.publish:
            results.append(RowResult(row=line, title=title, ok=True, errors=[]))
            continue
        try:
            await require_job_slot(db, current_user, company)
        except PaymentRequired:
            results.append(
                RowResult(
                    row=line, title=title, ok=False, errors=["over your plan's active job limit"]
                )
            )
            continue
        try:
            async with db.begin_nested():
                job = await service.create_job(job_in, enrich=False)
                await record_team_activity(
                    db, job.company_id, current_user, JOB_POSTED, job.title, job.id
                )
        except (ValueError, ValidationError) as exc:
            results.append(RowResult(row=line, title=title, ok=False, errors=[str(exc)[:300]]))
            continue
        published += 1
        results.append(RowResult(row=line, title=title, ok=True, errors=[], job_id=str(job.id)))
    valid = sum(r.ok for r in results)
    if body.publish:
        from app.domains.slack_connect import service as slack_connect

        slack_connect.on_bulk_import(company.id, published, len(results) - published, True)
    return BulkOut(
        published=published,
        valid=valid,
        invalid=len(results) - valid,
        ignored_columns=ignored,
        rows=results,
    )
