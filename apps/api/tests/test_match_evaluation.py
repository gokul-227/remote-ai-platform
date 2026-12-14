"""A-10: offline match evaluation harness and the synthetic regression set.

The synthetic cases are written from first principles and only guard against regressions; they are
not evidence of real-world accuracy (that needs independently judged cases, MATCH_QUALITY.md).
"""

import json

import pytest

from app.domains.matching.evaluation import SYNTHETIC_CASES, evaluate, load_cases, summary
from app.scripts import match_eval


def test_synthetic_set_is_labelled_synthetic():
    data = load_cases()
    assert data["label"] == "synthetic"
    assert "NOT judged" in data["note"]


def test_scorer_meets_the_synthetic_regression_floor():
    report = evaluate(load_cases())
    assert report.false_recommendations == []  # no unrelated job is ever recommended
    assert (report.pairwise_accuracy or 0) >= 0.93  # A-10 fixes: 96% on synthetic v2
    assert (report.mean_ndcg or 0) >= 0.95
    assert (report.precision or 0) >= 0.8
    assert (report.recall or 0) >= 0.95
    # Calibration: higher score bands hold better-graded jobs.
    means = [b["mean_grade"] for b in report.bands if b["mean_grade"] is not None]
    assert means == sorted(means)


def test_profiles_without_judgements_are_skipped():
    report = evaluate(load_cases())
    assert "new-member" not in {r.profile for r in report.profiles}


def _cases(tmp_path, judgements, label="judged"):
    data = {
        "label": label,
        "jobs": [
            {"id": "fit", "title": "Data Engineer", "description": "Python and Spark on AWS."},
            {"id": "off", "title": "Pastry Chef", "description": "Bake croissants."},
        ],
        "profiles": [
            {
                "id": "p",
                "skills": ["Python", "Spark", "AWS"],
                "primary_role": "Data Engineer",
                "judgements": judgements,
            }
        ],
    }
    path = tmp_path / "cases.json"
    path.write_text(json.dumps(data))
    return path


def test_metrics_on_a_small_judged_file(tmp_path):
    report = evaluate(load_cases(_cases(tmp_path, {"fit": 3, "off": 0})))
    assert report.label == "judged"
    assert report.pairwise_accuracy == 1.0
    assert report.mean_ndcg == pytest.approx(1.0)
    assert report.precision == 1.0
    assert report.recall == 1.0
    text = summary(report)
    assert "pairwise ordering accuracy: 100%" in text
    assert "NOT a measure" not in text


def test_inverted_judgements_fail_the_cli(tmp_path, capsys):
    # A judge who rates the pastry job the better fit: ordering is wrong and the gate fails.
    assert match_eval.main(["--cases", str(_cases(tmp_path, {"fit": 0, "off": 3}))]) == 1
    assert "unrelated jobs recommended: 1" in capsys.readouterr().out


def test_cli_passes_on_the_synthetic_set(capsys):
    assert match_eval.main([]) == 0
    assert "synthetic" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("bad", "error"), [({"missing": 3}, "unknown job"), ({"fit": 5}, "grade must be")]
)
def test_invalid_case_files_are_rejected(tmp_path, bad, error):
    with pytest.raises(ValueError, match=error):
        load_cases(_cases(tmp_path, bad))


def test_default_case_file_ships_with_the_package():
    assert SYNTHETIC_CASES.is_file()
