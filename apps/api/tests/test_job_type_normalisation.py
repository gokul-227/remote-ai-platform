"""Source employment types map to one spelling; salaried roles never read as freelance."""

import pytest

from app.domains.jobs.aggregators.base import BaseAggregator

norm = BaseAggregator.normalize_job_type


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("FULL_TIME", "full-time"),
        ("Full-time, Permanent", "full-time"),
        ("Contract / Full-time", "full-time"),
        ("Permanent", "full-time"),
        ("Vollzeit", "full-time"),
        ("Contrat à durée indéterminée", "full-time"),
        ("Fixed-term", "temporary"),
        ("Contract / Freelance", "contract"),
        ("Freelance", "freelance"),
        ("Gig", "freelance"),
        ("Part time", "part-time"),
        (None, "unspecified"),
        ("Remote", "unspecified"),
    ],
)
def test_normalize_job_type(raw, expected):
    assert norm(raw) == expected
