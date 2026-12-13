# AI product audit

13 December 2026 · Local source and synthetic tests only. Paths below are relative to `apps/api`.

[Master roadmap](MASTER_ROADMAP.md) item 11 and [master audit](MASTER_AUDIT.md) findings A-10 and A-07 guide this review. Keep the current match weights pending stronger evidence. Keep upload success and parsing success separate in the product.

## Match evaluation (A-10)

`app/domains/matching/service.py` computes a deterministic score. Skills contribute 40%, role 30%, experience 12%, timezone 6%, compensation and remote fit 5% each, and availability 2% (currently constant). Missing job skills trigger whole-word matching against job text. With profile evidence, zero skill matches and role score at most 45 cap the result at 35, below the repository recommendation floor of 50. Empty profiles bypass this cap. A score of 80 does not imply an 80% chance of success.

- `tests/test_match_relevance.py` now includes 12 hand-labelled synthetic pairs across professions, including German and French examples. Each target must reach 50 and each distractor must fall below it. Other cases cover generic titles, missing experience and word boundaries. Targets get descriptions while distractors get only titles. This checks regressions under favorable conditions and leaves realistic near-ties, sparse profiles and multilingual coverage underexplored.
- `app/domains/matching/quality.py` groups stored matches at 40, 60 and 80. The legacy `shown` field counts generated rows. Impressions are unknown. A save or application counts once toward `positive` per match and may predate the match or originate elsewhere. Dismissal reflects current status. Silence is unlabelled. `tests/test_match_quality.py` checks aggregation, status validation and staff access to `GET /api/v1/admin/matching/quality`.
- `tests/test_match_ranking.py` compares four profiles against a common pool of synthetic jobs. It checks full, partial and weak matches with overlapping skills.
- Before tuning, freeze a held-out set with independently judged relevance, equally detailed alternatives and hard negatives. Compare precision at five and missed relevant jobs at the threshold by profession, language and profile completeness. Record actual impressions with rank and scorer version before attributing subsequent actions. Existing counts cannot establish accuracy or causal lift.

## Resume parsing (A-07)

`app/domains/engineers/service.py` stores the private file first. Extraction runs in a thread on the worker by default. The inline fallback keeps it in the request. `resume_extraction.py` reads up to 20 PDF pages or DOCX paragraphs, without OCR. `app/agents/resume_parser.py` sends only the first 4,000 extracted characters to analysis. Late sections, scans and table content can be missed. The default 45-second budget covers the model attempts together, excluding storage and extraction.

| `ai_parse_status` | Behavior and recovery |
| --- | --- |
| `processing` | Poll the member profile. Missing status does not establish success. |
| `parsed` | Store the structured draft, fill blank headline and bio from cleaned fields and merge skills. Ask the member to review omissions and inferred skills before relying on matches. |
| `no_text` | Empty or unreadable input skips analysis. Offer manual entry or a text-based file. |
| `quota_exceeded` | Quota rejection leaves the upload available. Offer manual entry. |
| `failed` | Timeout or exhausted provider fallback leaves the upload available. Explain that parsing failed and allow manual editing. |

The recovery suggestions are product recommendations. Storage or transaction failures can still fail the upload.

`tests/test_resume_upload_ai_parsing.py` uses real generated DOCX bytes, invalid input and stubbed parser outcomes. It checks draft storage, preservation of a written headline, skill merging, timeout, provider failure and replacement cleanup around commit. `tests/test_ai_reliability.py` exercises fallback success and propagation of provider failure without a fabricated profile. `tests/test_ai_output_bounds.py` checks malformed fields. These tests establish control flow, not factual extraction quality. Add synthetic PDF, scan, table, long-document and quota cases with expected fields. Track missing and invented skills separately because skills carry the largest match weight.

The `resume_parser` key and version `1` identify model calls separately from other AI features. Earlier untagged calls cannot establish parser-specific latency.

Replacement clears the old draft before parsing. The replacement tests confirm that failure or empty text leaves no stale draft and preserves member fields. Previously merged skills can still persist, so review them when replacing a resume.

## Verification

38 focused tests passed, 14 deselected across the five test files above with pytest selection `match or resume or bounds or via_fallback or structured_json`. A temporary local fixture adapted the repository's in-memory storage fake for uploads. Python socket connections and name resolution were blocked. No live storage, provider quality or production latency was evaluated.
