# Match quality (A-10) and the D-29 rescoring

Status: the offline harness and a synthetic regression set are in place. **Real-world accuracy is not
yet measured:** that needs independently judged examples (see "What the owner needs to provide").

## What exists

| Piece | Where | What it does |
|---|---|---|
| Scorer | `apps/api/app/domains/matching/service.py` (`MatchingService.score`) | Pure, rule-based, no AI and no I/O. Skills 40%, role 30%, experience 12%, timezone 6%, pay 5%, remote 5%, availability 2%, minus 20 points when a remote-only member meets a job that isn't remote. Skills compare across synonyms; neighbouring roles get partial role credit. Without evidence of fit (no shared skill and an unrelated title) the score is scaled and capped at 35, below the 50-point recommendation threshold (D-29, A-10). A single shared skill in a job whose title shares nothing with the member's role counts as incidental, not evidence, and gets the same cap. Acronym skills (AWS, REST, AI) count only in capitals and not as a standard's name ("AWs" after-works, "AWS D17.1" welding), both when jobs are imported and when stored skills are scored. |
| Evaluation harness | `apps/api/app/domains/matching/evaluation.py` | Scores labelled cases and reports pairwise ordering accuracy, nDCG@5, precision and recall at the 50-point threshold, unrelated jobs that would be recommended, and calibration by score band (the same bands as the staff console). |
| Synthetic cases | `apps/api/app/domains/matching/eval/synthetic_v1.json` | 23 jobs and 8 profiles across data, frontend, design, sales, accounting, nursing and writing, plus a profile with no data. Written from first principles, labelled `"synthetic"`. They are **not** judged by independent people. |
| CLI | `python -m app.scripts.match_eval [--cases FILE] [--min-pairwise 0.85]` | Prints the report. Exits 1 if any grade-0 job would be recommended or ordering accuracy falls below the floor. Offline: no database, no AI calls, no member data. |
| Regression test | `apps/api/tests/test_match_evaluation.py` | CI fails if the scorer recommends an unrelated synthetic job, or if ordering, nDCG, precision, recall or calibration fall below the floors. |
| Production signal | `apps/api/app/domains/matching/quality.py`, staff console "AI usage" | Saves, applications and "Not relevant" dismissals by score band. Descriptive only: impressions are not recorded, and a save may come from another channel. |
| Rescoring | `python -m app.scripts.rescore_matches [--dry-run]` | Recomputes every stored match with the current scorer (counts only in its output). |
| Rescoring on read | `MatchingService._rescore_stale` | Before listing recommendations, stored matches older than `SCORING_REVISED_AT` or than the member's last profile change are re-scored (at most 100 per request, highest scores first, so the matches people see are corrected first). |

## Synthetic results

`synthetic_v1.json` version 2 (28 jobs and 10 profiles) adds two profiles (a remote-only frontend
developer, a backend developer who writes "Postgres", "Node" and "JS") and four jobs aimed at the
fixes below. **This is a regression baseline, not an accuracy claim.**

| Metric (synthetic v2 cases) | D-29 scorer | A-10 fixes (2026-12-14) |
|---|---|---|
| Pairwise ordering accuracy | 93% | 96% |
| Mean nDCG@5 | 0.95 | 0.99 |
| Precision at score ≥ 50 (related or better) | 86% | 88% |
| Recall at score ≥ 50 | 83% | 100% |
| Unrelated jobs recommended | 0 | 0 |

On the original v1 cases alone the fixes move pairwise accuracy from 92% to 95% and recall from 93%
to 100%. Calibration (mean grade 0–3 per band) after the fixes: 0–40: 0.13 · 40–60: 1.6 · 60–80: 2.27 ·
80–100: 2.9. The CI floors in `tests/test_match_evaluation.py` were raised to pairwise ≥ 93%,
nDCG@5 ≥ 0.95, precision ≥ 80%, recall ≥ 95%.

### The four weaknesses and their fixes (owner-approved 2026-12-14)

| # | Weakness under D-29 | Fix in `matching/service.py` | Shown to the member |
|---|---|---|---|
| 1 | Remote preference weighed 5%: a remote-seeking nurse saw an onsite ICU role (97) above a telehealth role (82). | A member whose stated preference is remote only (no "hybrid", "onsite" or "office") loses `REMOTE_MISMATCH_PENALTY` = 20 points on a job that isn't remote. Hybrid or unstated preferences are not penalised. Telehealth now 82, onsite 77. | "This job isn't remote; your profile prefers remote work." |
| 2 | Neighbouring roles fell below 50: a frontend developer got a full-stack role at 44.5. | `NEIGHBOUR_ROLES` lists adjacent roles (frontend ↔ full-stack/web, data engineer ↔ analytics engineer, accountant ↔ bookkeeper, sales roles, writing roles, design roles). A neighbouring title scores 60 for role fit instead of 15. Full-stack now 58. | "The job title is a role next to yours." |
| 3 | Unrelated jobs tied at 34.5, so their order was arbitrary. | Jobs with no evidence of fit are scaled (×0.75) and ordered by how much of the member's role, headline and skill vocabulary the job text mentions (whole words or a shared 6-letter stem), still capped at 35, below the threshold. | Unchanged ("The job title is not close to your role."); the score stays below 50. |
| 4 | No synonyms: "Postgres" didn't match "PostgreSQL", "JS" didn't match "JavaScript". | `SKILL_SYNONYMS` groups spellings (PostgreSQL/Postgres, JavaScript/JS, TypeScript/TS, Node.js/Node/NodeJS, React, Next.js, Vue, Kubernetes/k8s, AWS, GCP, CSS3, HTML5, C#, machine learning/ML, SEO, Salesforce/SFDC, Excel, UX, UI). Listed skills compare by canonical name; text mentions accept any spelling, still as whole words ("JS" never matches "JSON"). | The matching skills listed are the job's (or, from text, the member's) own spellings. |

Each fix has a unit test in `apps/api/tests/test_match_fixes.py`. Remaining known misorderings on the
synthetic set: a data engineer sees an SRE role (grade 1) above an analytics-engineer role (grade 2);
a sales rep's weakly related support and Swedish sales roles sit with the unrelated jobs. Leave these
to the judged run.

## What the owner needs to provide (blocks real accuracy figures)

1. **Independently judged cases.** Use the same JSON format with `"label": "judged"`. Profiles and
   jobs must be **anonymised**: copy role, skills, years, headline-like text and job title,
   description and skills, never names, emails or ids. A useful first set is about 20 profiles × 10
   jobs each, graded 0–3 by someone who did not write the scorer. Keep the file **out of the public
   repo** (for example in the private backup bucket) and run:
   `python -m app.scripts.match_eval --cases /path/to/judged.json`.
2. **A decision on the targets.** Proposed: pairwise ≥ 85%, no grade-0 job recommended, recall ≥ 70%
   at the 50 threshold. After the judged run, tune the weights and the remote, neighbouring-role and
   synonym rules above, re-running each change against both case files.
3. **Run the D-29 rescoring in production.** This is a production data change, done after the scorer
   is deployed (it was deployed with D-29). On the VM, inside the API container:
   `python -m app.scripts.rescore_matches --dry-run`, check the counts (scored / changed /
   recommended before and after), then run it without `--dry-run`. It is idempotent and prints counts
   only. Afterwards the staff console's match-quality bands reflect the new scores. Stored scores change again
   with the A-10 fixes: run the rescoring once more after the release that ships them.
4. **Impressions.** To turn the console's descriptive bands into a click-through or save rate, the app
   would need to record which matches were actually shown. That is a product and privacy decision:
   a new event, retention and an export entry.
