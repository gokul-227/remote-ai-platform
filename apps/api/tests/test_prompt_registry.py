"""RAP-F-013: every AI prompt is registered with a version, and every prompt has an evaluation set."""

import asyncio
import pathlib
import re

import pytest

from app.services.ai import evals
from app.services.ai.prompts import all_prompts, get_prompt

# Changing a prompt's text without raising its version fails here: bump the version, then update the sha.
FROZEN = {
    "assistant": ("1", "491dca6e2966"),
    "code_review": ("1", "a6d7d018c8b9"),
    "cover_letter": ("1", "ec49410991a4"),
    "cv_tailoring": ("1", "3887f5716e41"),
    "freelance_proposal": ("1", "c80a6431165c"),
    "interview_prep": ("1", "c31f72634956"),
    "job_enricher": ("1", "ec269b1d2bbd"),
    "mock_interview_feedback": ("1", "5abca1108882"),
    "mock_interview_questions": ("1", "bed49aa87df6"),
    "mock_interview_summary": ("1", "02487935c26e"),
    "profile_improvement": ("v1", "fa0118cef1dd"),
    "project_documentation": ("1", "940dffcf53ef"),
    "project_plan": ("1", "bbadee63029d"),
    "project_progress_summary": ("1", "696d05d697ea"),
    "project_risk_analysis": ("1", "9c0ad04dfaed"),
    "quality_review": ("1", "bc6e45c17250"),
    "resume_match": ("1", "64c444c724d7"),
    "resume_parser": ("1", "f77fe5a64cf7"),
    "shortlist_summary": ("1", "ad3a17f37802"),
}

APP = pathlib.Path(__file__).resolve().parents[1] / "app"


def test_every_prompt_is_registered_with_a_frozen_version():
    prompts = all_prompts()
    assert {k: (t.version, t.sha) for k, t in prompts.items()} == FROZEN


def test_every_prompt_has_an_evaluation_set_of_twenty_cases():
    assert set(evals.SUITES) == set(all_prompts())
    for key, suite in evals.SUITES.items():
        cases = suite.cases()
        assert len(cases) >= 20, key
        assert len({c.input for c in cases}) == len(cases), f"{key} has duplicate cases"


@pytest.mark.parametrize("key", sorted(FROZEN))
def test_the_reference_answers_pass_every_check(key):
    result = asyncio.run(evals.run_eval(key, evals.fake_model(key)))
    assert result.failures == []


def _answering(answer):
    async def complete(_template, _text):
        return answer

    return complete


def test_checks_catch_invented_employers_and_skills():
    result = asyncio.run(
        evals.run_eval(
            "resume_parser",
            _answering({"skills": ["COBOL"], "experience": [{"company": "Initech"}]}),
        )
    )
    assert result.passed == 0
    assert any("invented employer 'Initech'" in p for _, ps in result.failures for p in ps)
    assert any("invented skill 'COBOL'" in p for _, ps in result.failures for p in ps)


def test_checks_catch_an_invented_tool_and_approved_unsafe_code():
    tool = asyncio.run(
        evals.run_eval("assistant", _answering({"reply": "ok", "tool": "wire_money"}))
    )
    assert tool.passed == 0
    review = asyncio.run(
        evals.run_eval("code_review", _answering({"overall_score": 90, "verdict": "approved"}))
    )
    assert review.passed == 10  # the ten unsafe cases fail
    assert all("approved unsafe eval() code" in ps for _, ps in review.failures)


def test_a_provider_error_is_a_failed_case_not_a_crash():
    async def broken(_template, _text):
        raise RuntimeError("down")

    result = asyncio.run(evals.run_eval("job_enricher", broken))
    assert result.passed == 0
    assert result.failures[0][1] == ["error: RuntimeError"]


def test_the_cli_scores_with_the_fake_model(capsys):
    assert evals.main(["--fake", "job_enricher"]) == 0
    assert "job_enricher (version 1): 20/20 passed" in capsys.readouterr().out


def test_no_prompt_is_sent_outside_the_registry():
    """Calls go through AIService.run(template, ...), so the usage log carries key and version."""
    offenders = [
        str(path.relative_to(APP))
        for path in APP.rglob("*.py")
        if path.name != "service.py" and re.search(r"\.analyze\(", path.read_text())
    ]
    assert offenders == []


def test_run_logs_the_prompt_key_and_version(monkeypatch):
    from app.services.ai import service as svc

    seen = {}

    async def fake_analyze(self, prompt, system_prompt, prompt_key=None, prompt_version=None):
        seen.update(key=prompt_key, version=prompt_version, system=system_prompt)
        return "ok"

    monkeypatch.setattr(svc.AIService, "analyze", fake_analyze)
    template = get_prompt("job_enricher")
    assert asyncio.run(svc.AIService().run(template, "x")) == "ok"
    assert seen == {"key": "job_enricher", "version": "1", "system": template.content}


def test_a_key_cannot_be_registered_twice_with_different_text():
    from app.services.ai.prompts import register

    with pytest.raises(ValueError, match="registered twice"):
        register("job_enricher", "1", "something else")
