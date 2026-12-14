# Match quality (A-10) and the D-29 rescoring

Status: the offline harness and a synthetic regression set are in place. **Real-world accuracy is not
yet measured:** that needs independently judged examples (see "What the owner needs to provide").

## What exists

| Piece | Where | What it does |
|---|---|---|
| Scorer | `apps/api/app/domains/matching/service.py` (`MatchingService.score`) | Pure, rule-based, no AI and no I/O. Skills 40%, role 30%, experience 12%, timezone 6%, pay 5%, remote 5%, availability 2%. Without evidence of fit (no shared skill and an unrelated title) the score is capped at 35, below the 50-point recommendation threshold (D-29). |
| Evaluation harness | `apps/api/app/domains/matching/evaluation.py` | Scores labelled cases and reports pairwise ordering accuracy, nDCG@5, precision and recall at the 50-point threshold, unrelated jobs that would be recommended, and calibration by score band (the same bands as the staff console). |
| Synthetic cases | `apps/api/app/domains/matching/eval/synthetic_v1.json` | 23 jobs and 8 profiles across data, frontend, design, sales, accounting, nursing and writing, plus a profile with no data. Written from first principles, labelled `"synthetic"`. They are **not** judged by independent people. |
| CLI | `python -m app.scripts.match_eval [--cases FILE] [--min-pairwise 0.85]` | Prints the report. Exits 1 if any grade-0 job would be recommended or ordering accuracy falls below the floor. Offline: no database, no AI calls, no member data. |
| Regression test | `apps/api/tests/test_match_evaluation.py` | CI fails if the scorer recommends an unrelated synthetic job, or if ordering, nDCG, precision, recall or calibration fall below the floors. |
| Production signal | `apps/api/app/domains/matching/quality.py`, staff console "AI usage" | Saves, applications and "Not relevant" dismissals by score band. Descriptive only: impressions are not recorded, and a save may come from another channel. |
| Rescoring | `python -m app.scripts.rescore_matches [--dry-run]` | Recomputes every stored match with the current scorer (counts only in its output). |

## Synthetic results (scorer at D-29)

Measured 2026-12-14 on `synthetic_v1`. **This is a regression baseline, not an accuracy claim.**

| Metric | Value |
|---|---|
| Pairwise ordering accuracy | 92% |
| Mean nDCG@5 | 0.96 |
| Precision at score ≥ 50 (related or better) | 88% |
| Recall at score ≥ 50 | 93% |
| Unrelated jobs recommended | 0 |

Calibration (mean grade 0–3 per band): 0–40: 0.14 · 40–60: 1.67 · 60–80: 2.43 · 80–100: 2.86. Higher bands
hold better-fitting jobs, as they should.

### Weaknesses the synthetic set shows (not tuned, by decision)

PHASE_STATUS says not to tune before judged examples exist, so these are recorded, not changed:

1. **Remote preference weighs little.** A nurse whose profile says "remote" sees an onsite ICU role
   (97) above a telehealth role (82). The remote factor is 5% of the score, so a stated preference
   barely moves the ranking.
2. **Neighbouring roles fall below the threshold.** A frontend developer gets a full-stack role at
   44.5: the titles share no distinctive word, and one skill mention out of four scores 25%.
3. **Many unrelated jobs tie at the cap (about 34.5).** Ordering among non-matches is arbitrary.
   That is harmless while they stay hidden below 50, but it matters if a "show more" list ever goes
   below the threshold.
4. **Imported jobs without a skill list** depend on whole-word mentions in the text. Synonyms
   ("PostgreSQL" vs "Postgres", "JS" vs "JavaScript") are not matched.

## What the owner needs to provide (blocks real accuracy figures)

1. **Independently judged cases.** Use the same JSON format with `"label": "judged"`. Profiles and
   jobs must be **anonymised**: copy role, skills, years, headline-like text and job title,
   description and skills, never names, emails or ids. A useful first set is about 20 profiles × 10
   jobs each, graded 0–3 by someone who did not write the scorer. Keep the file **out of the public
   repo** (for example in the private backup bucket) and run:
   `python -m app.scripts.match_eval --cases /path/to/judged.json`.
2. **A decision on the targets.** Proposed: pairwise ≥ 85%, no grade-0 job recommended, recall ≥ 70%
   at the 50 threshold. Only after the judged run should the weights or the remote, neighbouring-role
   and synonym rules above be tuned, each change re-run against both case files.
3. **Run the D-29 rescoring in production.** This is a production data change, done after the scorer
   is deployed (it was deployed with D-29). On the VM, inside the API container:
   `python -m app.scripts.rescore_matches --dry-run`, check the counts (scored / changed /
   recommended before and after), then run it without `--dry-run`. It is idempotent and prints counts
   only. Afterwards the staff console's match-quality bands reflect the new scores.
4. **Impressions.** To turn the console's descriptive bands into a click-through or save rate, the app
   would need to record which matches were actually shown. That is a product and privacy decision:
   a new event, retention and an export entry.
