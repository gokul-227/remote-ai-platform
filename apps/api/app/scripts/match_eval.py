"""Evaluate the job-match scorer against labelled cases (A-10). Offline: no database, no AI.

    python -m app.scripts.match_eval [--cases path/to/cases.json] [--min-pairwise 0.85]

Without --cases it runs the SYNTHETIC regression set (app/domains/matching/eval/synthetic_v1.json),
which is not a measure of real-world accuracy. Exits 1 when an unrelated (grade 0) job would be
recommended or pairwise ordering accuracy is below --min-pairwise.
"""

import argparse
from pathlib import Path

from app.domains.matching.evaluation import SYNTHETIC_CASES, evaluate, load_cases, summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--cases", type=Path, default=SYNTHETIC_CASES)
    parser.add_argument("--min-pairwise", type=float, default=0.85)
    args = parser.parse_args(argv)
    report = evaluate(load_cases(args.cases))
    print(summary(report))
    failed = (
        bool(report.false_recommendations) or (report.pairwise_accuracy or 0.0) < args.min_pairwise
    )
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
