"""Offline ranking on a shared pool of synthetic jobs with explicit requirements."""

from types import SimpleNamespace

import pytest

from app.domains.matching.service import MatchingService

# Shared tools create partial matches across professions.
JOBS = {
    "Cartographer": ["QGIS", "Illustrator", "Map design"],
    "Illustrator": ["Illustrator", "Photoshop", "Drawing"],
    "Photographer": ["Photoshop", "Lightroom", "Lighting"],
    "Surveyor": ["QGIS", "AutoCAD", "Geodesy"],
}


@pytest.mark.parametrize(
    ("role", "skills", "best", "partial", "unrelated"),
    [
        ("GIS Analyst", ["QGIS", "Map design"], "Cartographer", "Surveyor", "Photographer"),
        ("Concept Artist", ["Illustrator", "Drawing"], "Illustrator", "Cartographer", "Surveyor"),
        ("Studio Artist", ["Photoshop", "Lighting"], "Photographer", "Illustrator", "Surveyor"),
        ("Civil Technician", ["QGIS", "Geodesy"], "Surveyor", "Cartographer", "Illustrator"),
    ],
    ids=["mapping", "illustration", "photography", "surveying"],
)
def test_shared_job_pool_ranks_by_professional_fit(role, skills, best, partial, unrelated):
    profile = SimpleNamespace(
        id=role, primary_role=role, headline=None, skills=skills, years_of_experience=4,
        timezone=None, hourly_rate=None, remote_preference=None,
    )
    scores = {}
    for title, requirements in JOBS.items():
        job = SimpleNamespace(
            id=title, title=title, description="", skills=requirements, experience_level="mid",
            remote_preference=None, budget_max=None, is_remote=True,
        )
        scores[title] = MatchingService.score(profile, job)["overall_score"]

    assert scores[best] > max(score for title, score in scores.items() if title != best), scores
    assert scores[partial] > scores[unrelated], scores
