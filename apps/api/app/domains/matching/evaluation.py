"""Offline evaluation of the job-match scorer (A-10).

Runs `MatchingService.score` (pure, no I/O, no AI) over labelled cases and reports ranking and
threshold metrics. A case file holds jobs, profiles and per-profile grades:

    3 = strong fit, 2 = related, 1 = weak, 0 = unrelated

`eval/synthetic_v1.json` is SYNTHETIC: written from first principles as a regression check. It
says nothing about real-world accuracy. Independently judged cases use the same format with
"label": "judged" (see docs/transformation/MATCH_QUALITY.md); they must not contain personal data.
"""

import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from app.domains.matching.quality import BANDS
from app.domains.matching.service import MatchingService

SYNTHETIC_CASES = Path(__file__).parent / "eval" / "synthetic_v1.json"
RECOMMEND_AT = 50.0  # the recommendation threshold the product uses
RELEVANT_GRADE = 2  # "related" or better counts as a good recommendation
NDCG_K = 5

_JOB_DEFAULTS: dict[str, Any] = {
    "title": "",
    "description": "",
    "skills": [],
    "experience_level": None,
    "remote_preference": None,
    "budget_max": None,
    "is_remote": True,
}
_PROFILE_DEFAULTS: dict[str, Any] = {
    "skills": [],
    "years_of_experience": None,
    "primary_role": None,
    "headline": None,
    "timezone": None,
    "hourly_rate": None,
    "remote_preference": None,
}


@dataclass
class ProfileResult:
    profile: str
    judged: int
    pairwise_accuracy: float | None
    ndcg: float | None
    ranking: list[tuple[str, float, int]]  # (job id, score, grade), best score first


@dataclass
class Report:
    label: str
    profiles: list[ProfileResult] = field(default_factory=list)
    pairwise_accuracy: float | None = None
    mean_ndcg: float | None = None
    precision: float | None = None  # of recommended (score >= 50), share graded related or better
    recall: float | None = None  # of related-or-better jobs, share recommended
    false_recommendations: list[tuple[str, str, float]] = field(
        default_factory=list
    )  # grade 0, score >= 50
    bands: list[dict[str, Any]] = field(default_factory=list)


def load_cases(path: Path = SYNTHETIC_CASES) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    jobs = {j["id"] for j in data["jobs"]}
    for p in data["profiles"]:
        for job_id, grade in p.get("judgements", {}).items():
            if job_id not in jobs:
                raise ValueError(f"{p['id']}: unknown job {job_id}")
            if grade not in (0, 1, 2, 3):
                raise ValueError(f"{p['id']}/{job_id}: grade must be 0-3")
    return data


def _ns(defaults: dict[str, Any], item: dict[str, Any]) -> Any:
    """Duck-typed stand-in for a profile or job row (the scorer only reads attributes)."""
    return SimpleNamespace(**{**defaults, **{k: v for k, v in item.items() if k != "judgements"}})


def _dcg(grades: list[int]) -> float:
    return sum((2**g - 1) / math.log2(i + 2) for i, g in enumerate(grades))


def evaluate(data: dict[str, Any]) -> Report:
    jobs = {j["id"]: _ns(_JOB_DEFAULTS, j) for j in data["jobs"]}
    report = Report(label=str(data.get("label", "unknown")))
    pairs_ok = pairs_all = 0.0
    tp = recommended = relevant = 0
    by_band: dict[int, list[int]] = {lo: [] for lo, _ in BANDS}
    for p in data["profiles"]:
        judged = p.get("judgements", {})
        if not judged:
            continue
        profile = _ns(_PROFILE_DEFAULTS, p)
        scored = [
            (jid, float(MatchingService.score(profile, jobs[jid])["overall_score"]), g)
            for jid, g in judged.items()
        ]
        scored.sort(key=lambda r: (-r[1], r[0]))

        ok = total = 0.0
        for i, (_, si, gi) in enumerate(scored):
            for _, sj, gj in scored[i + 1 :]:
                if gi == gj:
                    continue
                total += 1
                if si == sj:
                    ok += 0.5
                elif (si > sj) == (gi > gj):
                    ok += 1
        pairs_ok += ok
        pairs_all += total

        ideal = _dcg(sorted((g for *_, g in scored), reverse=True)[:NDCG_K])
        ndcg = _dcg([g for *_, g in scored][:NDCG_K]) / ideal if ideal else None

        for jid, s, g in scored:
            rec = s >= RECOMMEND_AT
            recommended += rec
            relevant += g >= RELEVANT_GRADE
            tp += rec and g >= RELEVANT_GRADE
            if rec and g == 0:
                report.false_recommendations.append((p["id"], jid, s))
            lo = next(lo for lo, hi in BANDS if s < hi)
            by_band[lo].append(g)

        report.profiles.append(
            ProfileResult(p["id"], len(scored), ok / total if total else None, ndcg, scored)
        )

    report.pairwise_accuracy = pairs_ok / pairs_all if pairs_all else None
    ndcgs = [r.ndcg for r in report.profiles if r.ndcg is not None]
    report.mean_ndcg = sum(ndcgs) / len(ndcgs) if ndcgs else None
    report.precision = tp / recommended if recommended else None
    report.recall = tp / relevant if relevant else None
    for lo, hi in BANDS:
        grades = by_band[lo]
        report.bands.append(
            {
                "band": f"{lo}–{min(hi, 100)}",
                "pairs": len(grades),
                "mean_grade": round(sum(grades) / len(grades), 2) if grades else None,
                "share_relevant": round(sum(g >= RELEVANT_GRADE for g in grades) / len(grades), 2)
                if grades
                else None,
            }
        )
    return report


def summary(report: Report) -> str:
    """Plain-text report: case ids, scores and grades only (no member data)."""

    def pct(x: float | None) -> str:
        return "n/a" if x is None else f"{x:.0%}"

    lines = [
        f"cases: {report.label}"
        + (" (NOT a measure of real-world accuracy)" if report.label == "synthetic" else ""),
        f"pairwise ordering accuracy: {pct(report.pairwise_accuracy)}",
        f"mean nDCG@{NDCG_K}: "
        + ("n/a" if report.mean_ndcg is None else f"{report.mean_ndcg:.3f}"),
        f"recommendations (score >= {RECOMMEND_AT:g}): precision {pct(report.precision)}, recall {pct(report.recall)}",
        f"unrelated jobs recommended: {len(report.false_recommendations)}",
    ]
    for prof, job, s in report.false_recommendations:
        lines.append(f"  ! {prof} -> {job} at {s:g}")
    lines.append("calibration by score band (mean grade 0-3, share related or better):")
    for b in report.bands:
        lines.append(
            f"  {b['band']:>7}: {b['pairs']:>3} pairs, mean grade {b['mean_grade']}, relevant {b['share_relevant']}"
        )
    lines.append("per profile:")
    for r in report.profiles:
        nd = "n/a" if r.ndcg is None else f"{r.ndcg:.2f}"
        lines.append(f"  {r.profile}: pairwise {pct(r.pairwise_accuracy)}, nDCG {nd}")
        lines.append("    " + ", ".join(f"{j}={s:g}/g{g}" for j, s, g in r.ranking))
    return "\n".join(lines)
