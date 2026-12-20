"""A-10 fixes (owner-approved 2026-12-14): remote-only preference, neighbouring roles, skill
synonyms and ordering among jobs with no evidence of fit. Scoring stays pure, explainable and AI-free."""

import uuid
from types import SimpleNamespace

from app.domains.matching.service import NO_EVIDENCE_CAP, MatchingService


def _pro(**over):
    base = {
        "id": uuid.uuid4(),
        "skills": ["React", "TypeScript", "CSS"],
        "years_of_experience": 4,
        "primary_role": "Frontend Developer",
        "headline": None,
        "timezone": None,
        "hourly_rate": None,
        "remote_preference": None,
    }
    return SimpleNamespace(**{**base, **over})


def _job(title: str, description: str = "", **over):
    base = {
        "id": uuid.uuid4(),
        "title": title,
        "description": description,
        "skills": [],
        "experience_level": None,
        "remote_preference": None,
        "budget_max": None,
        "is_remote": True,
    }
    return SimpleNamespace(**{**base, **over})


def _score(pro, job):
    return MatchingService.score(pro, job)


def test_remote_only_member_ranks_a_remote_job_above_an_equal_onsite_one_and_is_told_why():
    pro = _pro(remote_preference="remote")
    remote = _job("Frontend Developer", "React and TypeScript.", skills=["React", "TypeScript"])
    onsite = _job(
        "Frontend Developer",
        "React and TypeScript.",
        skills=["React", "TypeScript"],
        is_remote=False,
    )
    r, o = _score(pro, remote), _score(pro, onsite)
    assert r["overall_score"] - o["overall_score"] >= 20
    assert "isn't remote" in o["reasoning"]
    assert "isn't remote" not in r["reasoning"]


def test_hybrid_or_unstated_preference_is_not_penalised():
    onsite = _job("Frontend Developer", "React.", skills=["React"], is_remote=False)
    for pref in (None, "hybrid", "remote or hybrid"):
        s = _score(_pro(remote_preference=pref), onsite)
        assert "isn't remote" not in s["reasoning"]


def test_neighbouring_role_reaches_the_recommendation_threshold_and_says_so():
    s = _score(_pro(), _job("Full-stack Engineer", "React front end, Node.js back end."))
    assert s["overall_score"] >= 50
    assert "role next to the one" in s["reasoning"]


def test_unrelated_role_is_not_a_neighbour():
    s = _score(
        _pro(), _job("Backend Engineer (Java)", "Spring Boot services.", skills=["Java", "Spring"])
    )
    assert s["overall_score"] < 50
    assert "role next to the one" not in s["reasoning"]


def test_skill_synonyms_match_in_listed_skills_and_in_text():
    pro = _pro(skills=["Postgres", "JS", "Node"], primary_role="Backend Developer")
    listed = _score(pro, _job("Backend Developer", skills=["PostgreSQL", "JavaScript", "Node.js"]))
    assert listed["skill_score"] == 100
    assert listed["missing_skills"] == []
    text = _score(pro, _job("API Engineer", "Services in NodeJS on a PostgreSQL database."))
    assert set(text["matching_skills"]) == {"Postgres", "Node"}


def test_short_synonyms_stay_whole_words():
    pro = _pro(skills=["JS"], primary_role="Developer")
    s = _score(pro, _job("Office Manager", "Run the office; JSON exports weekly."))
    assert s["matching_skills"] == []


def test_non_matches_are_ordered_by_shared_vocabulary_and_stay_below_the_cap():
    pro = _pro(skills=["Figma", "Illustrator", "Photoshop"], primary_role="Graphic Designer")
    near = _job("Illustrator", "Editorial illustrations.", skills=["Illustration", "Procreate"])
    far = _job("Staff Accountant", "Month-end close.")
    n, f = _score(pro, near)["overall_score"], _score(pro, far)["overall_score"]
    assert f < n <= NO_EVIDENCE_CAP < 50
