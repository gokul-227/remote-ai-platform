"""
AI Matching Engine Service — Computes multi-factor score breakdown and explainable AI recommendations.
"""

import heapq
import re
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.core.logging import get_logger
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.repository import EngineerRepository
from app.domains.jobs.models import JobPost
from app.domains.jobs.repository import JobRepository
from app.domains.matching.models import JobMatch
from app.domains.matching.repository import MIN_RECOMMENDATION_SCORE, MatchingRepository
from app.services.ai import AIResponse

logger = get_logger("matching.service")


# Candidate search scores every public, open-to-work profile in pages of this
# size (in memory, no AI), keeping only the best in a bounded heap. The ceiling
# protects the worker; reaching it is logged rather than silently truncating.
CANDIDATE_PAGE_SIZE = 500
CANDIDATE_POOL_CEILING = 20000
# Stored matches older than this were scored by earlier rules and are re-scored on read.
SCORING_REVISED_AT = datetime(2026, 12, 20, tzinfo=UTC)


def _utc(value: datetime | None) -> datetime:
    """SQLite returns naive datetimes; stored times are UTC. A missing time counts as oldest."""
    if value is None:
        return datetime.min.replace(tzinfo=UTC)
    return value if value.tzinfo else value.replace(tzinfo=UTC)


# Most stored matches re-scored in one request when the scoring rules or the profile changed.
STALE_RESCORE_LIMIT = 1000
# Jobs a professional's recommendations are scored against when refreshed.
RECOMMENDATION_JOB_POOL = 100
# Highest score a job may get without any evidence of fit (no shared skill, unrelated title).
# Below the 50-point recommendation threshold.
NO_EVIDENCE_CAP = 35.0
# Title words too common to show that a job fits a role.
GENERIC_TITLE_WORDS = frozenset(
    "senior junior lead staff principal head chief remote team and for the with of in to a an "
    "engineer developer manager specialist analyst consultant associate officer assistant "
    "representative director coordinator intern trainee expert professional worker editor".split()
)


# A member who prefers remote work only: an onsite or hybrid job loses this many points (A-10).
REMOTE_MISMATCH_PENALTY = 20.0
# Role score for a neighbouring role (a frontend developer and a full-stack job).
NEIGHBOUR_ROLE_SCORE = 60.0

# Spellings of the same skill (A-10). Each group is matched as one skill; the first entry is the
# canonical name. Short aliases that are ordinary words ("go") are deliberately left out.
SKILL_SYNONYMS: tuple[tuple[str, ...], ...] = (
    ("postgresql", "postgres", "psql"),
    ("javascript", "js", "ecmascript"),
    ("typescript", "ts"),
    ("node.js", "nodejs", "node"),
    ("react", "react.js", "reactjs"),
    ("next.js", "nextjs"),
    ("vue", "vue.js", "vuejs"),
    ("kubernetes", "k8s"),
    ("golang", "go lang"),
    ("aws", "amazon web services"),
    ("gcp", "google cloud", "google cloud platform"),
    ("css", "css3"),
    ("html", "html5"),
    ("c#", "csharp"),
    ("machine learning", "ml"),
    ("seo", "search engine optimization", "search engine optimisation"),
    ("salesforce", "sfdc"),
    ("excel", "microsoft excel", "ms excel"),
    ("ux", "user experience"),
    ("ui", "user interface"),
)
_CANONICAL = {alias: group[0] for group in SKILL_SYNONYMS for alias in group}
_ALIASES = {group[0]: group for group in SKILL_SYNONYMS}

# Neighbouring roles (A-10): if the member's role or headline contains the key, a job title
# containing one of the values is a neighbouring role. Compared without spaces or hyphens.
NEIGHBOUR_ROLES: dict[str, tuple[str, ...]] = {
    "frontend": ("fullstack", "webdeveloper", "webengineer", "uiengineer", "uideveloper"),
    "backend": ("fullstack", "apiengineer", "apideveloper"),
    "fullstack": ("frontend", "backend", "webdeveloper", "softwareengineer", "softwaredeveloper"),
    "webdeveloper": ("frontend", "fullstack"),
    "dataengineer": ("analyticsengineer", "dataplatform", "etl"),
    "datascien": ("machinelearning", "mlengineer", "dataanalyst"),
    "dataanalyst": ("analyticsengineer", "businessintelligence", "datascien"),
    "graphicdesign": ("branddesign", "visualdesign"),
    "productdesign": ("uxdesign", "uidesign", "interactiondesign"),
    "uxdesign": ("productdesign", "uidesign", "interactiondesign"),
    "accountant": ("bookkeep", "accounting"),
    "bookkeep": ("accountant", "accounting"),
    "salesrep": ("salesdevelopment", "accountexecutive", "businessdevelopment"),
    "salesdevelopment": ("salesrepresentative", "accountexecutive", "businessdevelopment"),
    "accountexecutive": ("salesrepresentative", "salesdevelopment"),
    "contentwriter": ("copywriter", "technicalwriter", "contentstrateg"),
    "copywriter": ("contentwriter", "contentstrateg"),
    "technicalwriter": ("contentwriter", "documentation"),
}


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9+#.]+", text) if len(w) > 1}


def _canon(skill: str) -> str:
    s = skill.lower().strip()
    return _CANONICAL.get(s, s)


def _mentions_skill(text: str, skill: str) -> bool:
    """Whole-word mention of a skill or any of its spellings ("Postgres" for PostgreSQL)."""
    canon = _canon(skill)
    return any(_mentions(text, alias) for alias in _ALIASES.get(canon, (skill.lower(),)))


# Standards that share an acronym with a skill: "AWS D17.1" is the American Welding Society.
_NOT_A_SKILL = {"AWS": re.compile(r"\bAWS\s+[A-Z]\d")}


def _is_acronym(skill: str) -> bool:
    """AWS, GCP, AI, SQL: an all-capitals skill whose lower-case spelling is often another word
    ("Våra AWs" are Swedish after-work events, "the rest", "ai" in Portuguese)."""
    s = skill.strip()
    letters = [c for c in s if c.isalpha()]
    return 2 <= len(s) <= 5 and bool(letters) and all(c.isupper() for c in letters)


def _acronym_hits(raw: str, skill: str) -> tuple[int, int]:
    """(case-sensitive hits that are the skill, hits in any casing) in the original text."""
    pattern = rf"(?<![^\W_]){re.escape(skill.strip())}(?![^\W_])"
    exact = list(re.finditer(pattern, raw))
    standard = _NOT_A_SKILL.get(skill.strip())
    real = [m for m in exact if not (standard and standard.match(raw, m.start()))]
    return len(real), len(re.findall(pattern, raw, flags=re.IGNORECASE))


def _false_acronym(raw: str, skill: str) -> bool:
    """A stored acronym skill the text only shows in another casing or as a standard's name was
    extracted by mistake ("AWs" after-works, "AWS D17" welding). Listed skills the text never
    mentions are kept (a company may list skills without repeating them)."""
    if not _is_acronym(skill):
        return False
    real, any_case = _acronym_hits(raw, skill)
    return any_case > 0 and real == 0


def _mentions_skill_raw(raw: str, skill: str) -> bool:
    """Like _mentions_skill, but acronyms must appear in capitals and not as a standard's name."""
    if _is_acronym(skill):
        return _acronym_hits(raw, skill)[0] > 0
    return _mentions_skill(raw.lower(), skill)


def _squash(text: str) -> str:
    return re.sub(r"[\s\-_/]+", "", text.lower())


def _neighbour_role(role_text: str, title: str) -> bool:
    role, job = _squash(role_text), _squash(title)
    return any(
        key in role and any(n in job for n in neighbours)
        for key, neighbours in NEIGHBOUR_ROLES.items()
    )


def _affinity(profile_terms: set[str], job_text: str) -> float:
    """Share of the member's distinctive terms the job text mentions (0-1), counting a shared
    6-letter stem ("illustrator" and "illustrations"). Only orders jobs with no evidence of fit."""
    if not profile_terms:
        return 0.0
    job_words = _words(job_text)
    stems = {w[:6] for w in job_words if len(w) >= 6}
    hits = sum(1 for t in profile_terms if t in job_words or (len(t) >= 6 and t[:6] in stems))
    return hits / len(profile_terms)


def _mentions(text: str, skill: str) -> bool:
    """Whole-word mention of a skill ("java" must not match "javascript")."""
    return re.search(rf"(?<![^\W_]){re.escape(skill)}(?![^\W_])", text) is not None


class MatchingService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.match_repo = MatchingRepository(db)
        self.engineer_repo = EngineerRepository(db)
        self.job_repo = JobRepository(db)

    async def calculate_match(self, engineer: EngineerProfile, job: JobPost) -> JobMatch:
        """Score a professional against a job and persist the result."""
        return await self.match_repo.upsert_match(**self.score(engineer, job))

    @staticmethod
    def score(engineer: EngineerProfile, job: JobPost) -> dict[str, Any]:
        """
        Evaluate the multi-factor match between a profile and a job (pure, no I/O).

        Unknown is not a match (live audit 2026-12-13: imported jobs rarely list skills or a
        level, and defaults of 75/100 ranked unrelated jobs, e.g. a Swedish sales role, at 93%
        for a data engineer). Skills are read from the title and description when the job lists
        none, the title must fit the member's role, and without evidence of either the score is
        capped below the recommendation threshold.
        """
        eng_skill_list = [s for s in (engineer.skills or []) if s and s.strip()]
        # Skills compare by canonical name, so "Postgres" on a profile matches "PostgreSQL" (A-10).
        eng_skills = {_canon(s) for s in eng_skill_list}
        raw_text = f"{job.title or ''}\n{(job.description or '')[:20000]}"
        job_skill_list = [s for s in (job.skills or []) if s and s.strip() and not _false_acronym(raw_text, s)]
        job_skills = {_canon(s) for s in job_skill_list}
        job_title = (job.title or "").lower()
        job_text = raw_text.lower()


        # 1. Skill Score (0-100)
        listed = job_skill_list
        matching_skills = [s for s in listed if _canon(s) in eng_skills]
        missing_skills = [s for s in listed if _canon(s) not in eng_skills]
        if job_skills:
            skill_score = min(100.0, (len(matching_skills) / max(len(job_skills), 1)) * 100.0)
        elif eng_skills:
            # The job lists no skills: count the member's skills its title and text mention.
            matching_skills = [s for s in eng_skill_list if _mentions_skill_raw(raw_text, s)]
            skill_score = min(100.0, len(matching_skills) / min(len(eng_skills), 4) * 100.0)
        else:
            skill_score = 50.0  # nothing to compare: neutral

        # 2. Experience Score (0-100)
        exp_map = {"junior": 1, "mid": 3, "senior": 5, "lead": 8}
        # A job that doesn't state a level sets no experience requirement.
        required_exp = exp_map.get((job.experience_level or "").lower(), 0)
        candidate_exp = engineer.years_of_experience or 0

        if not required_exp or candidate_exp >= required_exp:
            experience_score = 100.0
        elif not candidate_exp:
            experience_score = 70.0  # the profile doesn't say: neutral, not a gap
        else:
            experience_score = max(40.0, 100.0 - (required_exp - candidate_exp) * 20.0)

        # 3. Role Score (0-100): does the title fit the member's role (or headline)?
        eng_role = (engineer.primary_role or "").lower().strip()
        role_words = _words(f"{eng_role} {(engineer.headline or '').lower()}")
        title_words = _words(job_title)
        distinctive = (role_words & title_words) - GENERIC_TITLE_WORDS
        if not role_words:
            role_score = 50.0  # no role on the profile: neutral
        elif eng_role and _mentions(job_title, eng_role):
            role_score = 100.0
        elif distinctive and (len(distinctive) > 1 or matching_skills):
            role_score = 85.0
        elif distinctive and not _neighbour_role(f"{eng_role} {(engineer.headline or '')}", job_title):
            # One shared word and no shared skill ("Data Entry Specialist" for a data engineer)
            # is no better than generic overlap (live review 2026-12-20).
            role_score = 45.0
        elif _neighbour_role(f"{eng_role} {(engineer.headline or '')}", job_title):
            role_score = NEIGHBOUR_ROLE_SCORE  # a neighbouring role, e.g. frontend vs full-stack
        elif role_words & title_words:
            role_score = 45.0  # only generic words in common ("engineer", "senior")
        else:
            role_score = 15.0

        # 4. Timezone Score (0-100): compares the job's stated timezone/region
        # constraint against the engineer's timezone, both free-text fields.
        job_tz_pref = (job.remote_preference or "").lower()
        eng_tz = (engineer.timezone or "").lower()
        if not job_tz_pref:
            timezone_score = 100.0  # job has no timezone constraint
        elif not eng_tz:
            timezone_score = 60.0  # constraint exists but engineer's timezone is unknown
        elif eng_tz in job_tz_pref or job_tz_pref in eng_tz:
            timezone_score = 100.0
        else:
            timezone_score = 50.0

        # Open to opportunities is an opt-in for the paid candidate search only;
        # free job matching neither filters nor down-scores members who haven't opted in.
        availability_score = 100.0
        compensation_score = 100.0
        if job.budget_max and engineer.hourly_rate and job.budget_max < engineer.hourly_rate:
            compensation_score = 60.0

        # 5. Remote Score (0-100): compares job remote status against the
        # engineer's actual remote-work preference, not just its presence.
        eng_remote_pref = (engineer.remote_preference or "").lower()
        if job.is_remote:
            if not eng_remote_pref or "remote" in eng_remote_pref:
                remote_score = 100.0
            elif "hybrid" in eng_remote_pref:
                remote_score = 70.0
            else:
                remote_score = 50.0
        else:
            if (
                "onsite" in eng_remote_pref
                or "on-site" in eng_remote_pref
                or "in-office" in eng_remote_pref
            ):
                remote_score = 100.0
            elif "hybrid" in eng_remote_pref:
                remote_score = 70.0
            else:
                remote_score = 40.0

        # Weighted Overall Score: fit (skills, role) carries most of the weight; factors that
        # default to "no constraint" (timezone, pay, remote, availability) carry little.
        overall_score = round(
            0.40 * skill_score
            + 0.30 * role_score
            + 0.12 * experience_score
            + 0.06 * timezone_score
            + 0.05 * compensation_score
            + 0.05 * remote_score
            + 0.02 * availability_score,
            1,
        )
        # A stated remote-only preference is a requirement, not a 5% detail (A-10): an onsite or
        # hybrid job ranks below remote jobs that fit as well.
        remote_only = "remote" in eng_remote_pref and not any(
            w in eng_remote_pref for w in ("hybrid", "onsite", "on-site", "office")
        )
        remote_mismatch = remote_only and not job.is_remote
        if remote_mismatch:
            overall_score = round(max(0.0, overall_score - REMOTE_MISMATCH_PENALTY), 1)
        # One shared skill in a job whose title has nothing in common with the member's role
        # ("AWS" in a product owner posting) is incidental, not evidence of fit (live review
        # 2026-12-20). Listed or found in the text alike; a title naming the skill still counts.
        incidental = (
            len(matching_skills) < 2
            and role_score <= 15.0
            and not any(_mentions_skill_raw(job.title or "", s) for s in matching_skills)
        )
        if (not matching_skills or incidental) and role_score <= 45.0 and (eng_skills or role_words):
            # No evidence the job fits this member: never recommend it. Within that band, order
            # by how much of the member's vocabulary the job mentions, so non-matches don't tie.
            terms = (role_words - GENERIC_TITLE_WORDS) | {
                w for s in eng_skill_list for w in _words(s.lower())
            }
            affinity = _affinity(terms, job_text)
            overall_score = min(round(overall_score * 0.75 + 8.0 * affinity, 1), NO_EVIDENCE_CAP)

        # Explainable AI rationale
        # The professional and the hiring team both read this text, so it never says "you".
        rationale_parts = []
        language_codes = {
            "english": "en", "german": "de", "deutsch": "de", "french": "fr", "spanish": "es",
            "portuguese": "pt", "dutch": "nl", "italian": "it", "polish": "pl", "swedish": "sv", "svenska": "sv",
        }
        spoken = {
            s.strip().casefold().split()[0]
            for s in getattr(engineer, "languages", None) or []
            if isinstance(s, str) and s.strip()
        }
        codes = {language_codes.get(s, s) for s in spoken} & set(language_codes.values())
        posting = (getattr(job, "language", None) or "").lower()
        if codes and posting in language_codes.values() and posting not in codes:
            overall_score = round(max(0.0, overall_score - 15), 1)
            rationale_parts.append(f"The posting language ({job.language}) is not listed on the profile.")
        if matching_skills:
            rationale_parts.append(
                f"Matches {len(matching_skills)} key skill{'s' if len(matching_skills) != 1 else ''} ({', '.join(matching_skills[:3])})."
            )
        if not required_exp:
            rationale_parts.append("The job doesn't state an experience level.")
        elif not candidate_exp:
            rationale_parts.append(
                f"The profile doesn't state years of experience (the job targets about {required_exp})."
            )
        elif candidate_exp >= required_exp:
            rationale_parts.append(
                f"Meets the experience level ({candidate_exp} years; the job targets about {required_exp})."
            )
        else:
            rationale_parts.append(
                f"{candidate_exp} years of experience; the job targets about {required_exp}."
            )
        if role_score == NEIGHBOUR_ROLE_SCORE:
            rationale_parts.append("The job title is a role next to the one on the profile.")
        elif role_score <= 15.0:
            rationale_parts.append("The job title is not close to the role on the profile.")
        if remote_mismatch:
            rationale_parts.append("This job isn't remote; the profile prefers remote work.")
        if missing_skills:
            rationale_parts.append(f"Not on the profile: {', '.join(missing_skills[:2])}.")

        analysis = AIResponse(
            score=overall_score,
            reason=rationale_parts,
            skills_match=matching_skills,
            experience_match=[f"{candidate_exp} years vs {required_exp} required"],
            recommendations=missing_skills,
        )

        return {
            "engineer_id": engineer.id,
            "job_id": job.id,
            "overall_score": overall_score,
            "skill_score": round(skill_score, 1),
            "experience_score": round(experience_score, 1),
            "role_score": round(role_score, 1),
            "timezone_score": round(timezone_score, 1),
            "availability_score": round(availability_score, 1),
            "compensation_score": round(compensation_score, 1),
            "remote_score": round(remote_score, 1),
            "reasoning": " ".join(analysis.reason),
            "matching_skills": analysis.skills_match,
            "missing_skills": analysis.recommendations,
        }

    async def get_recommendations_for_engineer(
        self,
        user_id: uuid.UUID,
        skip: int = 0,
        limit: int = 20,
        job_types: tuple[str, ...] | None = None,
    ) -> Sequence[JobMatch]:
        """Fetch or compute recommendations for logged in engineer; `job_types` narrows
        them (e.g. freelance/contract work) using the same explainable scores."""
        engineer = await self.engineer_repo.get_by_user_id(user_id)
        if not engineer:
            raise NotFoundError("Create your professional profile to get job recommendations")

        if not skip:
            await self._rescore_stale(engineer)
        existing = await self.match_repo.list_recommendations_for_engineer(
            engineer.id, skip=skip, limit=limit, job_types=job_types
        )

        # Sparse results (including dismissed and low scores) need only unscored jobs.
        if len(existing) < min(5, limit) and not skip:
            scored = await self.match_repo.scored_jobs(engineer.id)
            if job_types:
                rows = await self.db.execute(
                    select(JobPost)
                    .where(
                        func.upper(func.replace(JobPost.job_type, "-", "_")).in_(job_types),
                        JobPost.is_active.is_(True),
                        JobPost.is_deleted.is_(False),
                        JobPost.expired_at.is_(None),
                    )
                    .order_by(JobPost.posted_at.desc())
                    .limit(RECOMMENDATION_JOB_POOL)
                )
                jobs = list(rows.scalars())
            else:
                # Score against the newest public jobs (previously only 30),
                # narrowed by the professional's stated preferences when present.
                jobs = list(await self._preference_pool(user_id))
            missing = [job for job in jobs if job.id not in scored]
            if not missing:
                return existing
            # Consistent lock order across filtered and unfiltered concurrent requests.
            for job in sorted(missing, key=lambda row: row.id):
                await self.calculate_match(engineer, job)
            await self.db.commit()

            existing = await self.match_repo.list_recommendations_for_engineer(
                engineer.id, skip=skip, limit=limit, job_types=job_types
            )

        return existing

    async def _rescore_stale(self, engineer: EngineerProfile) -> int:
        """Re-score stored matches computed before the current scoring rules or before the
        member's last profile change, so recommendations never show outdated percentages.
        Bounded per request; the highest-scoring are refreshed first."""
        fresh_after = max(SCORING_REVISED_AT, _utc(engineer.updated_at))
        rows = (
            await self.db.execute(
                select(JobMatch.job_id, JobMatch.updated_at, JobMatch.overall_score)
                .join(JobPost, JobPost.id == JobMatch.job_id)
                .where(
                    JobMatch.engineer_id == engineer.id,
                    JobMatch.status != "dismissed",
                    JobPost.is_active.is_(True),
                    JobPost.is_deleted.is_(False),
                    JobPost.expired_at.is_(None),
                )
            )
        ).all()
        # Every stale match that could be shown (at or above the threshold) is refreshed in one
        # visit, highest first; scoring is pure arithmetic, so this stays fast (live: at most ~730).
        stale = sorted(
            (
                row
                for row in rows
                if _utc(row.updated_at) < fresh_after and row.overall_score >= MIN_RECOMMENDATION_SCORE
            ),
            # The matches people see first (highest scores) are refreshed first; ones that drop
            # below the threshold make room for the next batch on the next visit.
            key=lambda row: (-row.overall_score, row.job_id),
        )[:STALE_RESCORE_LIMIT]
        if not stale:
            return 0
        jobs = (await self.db.scalars(select(JobPost).where(JobPost.id.in_([r.job_id for r in stale])))).all()
        for job in sorted(jobs, key=lambda row: row.id):
            await self.calculate_match(engineer, job)
        await self.db.commit()
        return len(jobs)

    async def get_or_compute_match_for_job(self, user_id: uuid.UUID, job_id: uuid.UUID) -> JobMatch:
        """Fetch this engineer's existing match against one specific job, computing it on
        demand if it doesn't exist yet — used by the job detail page's AI match panel."""
        engineer = await self.engineer_repo.get_by_user_id(user_id)
        if not engineer:
            raise NotFoundError("Create your professional profile to see how you match this job")

        job = await self.job_repo.get_by_id(job_id)
        if not job:
            raise NotFoundError("Job post not found")

        existing = await self.match_repo.get_match(engineer.id, job.id)
        if existing:
            return existing

        await self.calculate_match(engineer, job)
        await self.db.commit()
        # Re-fetch rather than return calculate_match's result directly: that
        # object's `.job`/`.engineer` relationships aren't eager-loaded, and
        # JobMatchResponse needs them populated for the job detail page.
        match = await self.match_repo.get_match(engineer.id, job.id)
        if not match:
            raise NotFoundError("Failed to generate job match")
        return match

    async def get_top_candidates_for_job(
        self, job_id: uuid.UUID, skip: int = 0, limit: int = 20
    ) -> Sequence[JobMatch]:
        """Fetch top recommended engineer candidates for a company's job post."""
        job = await self.job_repo.get_by_id(job_id)
        if not job:
            raise NotFoundError("Job post not found")

        # Score every public, open-to-work profile (MATCH-01: previously the
        # first 1,000 by update time), keeping the best `keep` in a heap.
        keep = max(skip + limit, 50)
        already = await self.match_repo.engineer_ids_with_match(job_id)
        best: list[tuple[float, str, dict[str, Any]]] = []
        refresh: list[dict[str, Any]] = []
        seen = 0
        while seen < CANDIDATE_POOL_CEILING:
            page = await self.engineer_repo.search(skip=seen, limit=CANDIDATE_PAGE_SIZE)
            for engineer in page:
                match = self.score(engineer, job)
                if engineer.id in already:
                    refresh.append(match)  # keep stored scores current, not stale
                # Ties break on id so the same inputs always give the same list.
                item = (match["overall_score"], str(engineer.id), match)
                if len(best) < keep:
                    heapq.heappush(best, item)
                elif item[:2] > best[0][:2]:
                    heapq.heapreplace(best, item)
            seen += len(page)
            if len(page) < CANDIDATE_PAGE_SIZE:
                break
        else:
            logger.warning(
                f"Candidate pool reached {CANDIDATE_POOL_CEILING} profiles; the rest were not scored"
            )
        persisted = {m["engineer_id"] for _, _, m in best}
        for _, _, match in best:
            await self.match_repo.upsert_match(**match)
        for match in refresh:
            if match["engineer_id"] not in persisted:
                await self.match_repo.upsert_match(**match)
        await self.db.commit()

        return await self.match_repo.list_top_candidates_for_job(job_id, skip=skip, limit=limit)

    async def _preference_pool(self, user_id: uuid.UUID) -> Sequence[JobPost]:
        from sqlalchemy import or_

        from app.domains.jobs.models import JobPreference

        pref = await self.db.get(JobPreference, user_id)
        if pref is None:
            return await self.job_repo.search(is_remote=None, skip=0, limit=RECOMMENDATION_JOB_POOL)
        stmt = select(JobPost).where(
            JobPost.is_active.is_(True), JobPost.is_deleted.is_(False), JobPost.expired_at.is_(None)
        )
        if pref.job_types:
            stmt = stmt.where(func.lower(JobPost.job_type).in_([t.lower() for t in pref.job_types]))
        if pref.remote_scope == "remote":
            stmt = stmt.where(JobPost.is_remote.is_(True))
        if pref.titles:
            stmt = stmt.where(
                or_(*[func.lower(JobPost.title).like(f"%{t.lower()}%") for t in pref.titles])
            )
        if pref.min_salary:
            stmt = stmt.where(
                or_(JobPost.salary_max_yearly.is_(None), JobPost.salary_max_yearly >= pref.min_salary)
            )
        rows = await self.db.execute(
            stmt.order_by(JobPost.posted_at.desc()).limit(RECOMMENDATION_JOB_POOL)
        )
        jobs = list(rows.scalars())
        if len(jobs) < 5:  # preferences too narrow: fall back so the user still gets something
            jobs = list(
                await self.job_repo.search(is_remote=None, skip=0, limit=RECOMMENDATION_JOB_POOL)
            )
        return jobs
