# Support and administration runbook

Channel: the support address in the `SUPPORT_EMAIL` setting (Infisical). Targets: reply within 2 business
days; abuse reports and appeals within 1 business day.

| Request | What to do | Tool |
| --- | --- | --- |
| "Delete my account" with signed contracts/payments | Self-service answers 409 by design (`auth/retention.py`). Suspend the account, delete profile content and resume by hand, keep contract/payment rows as the retention policy requires; confirm in writing | Staff console → Users |
| Data export | Self-service: Settings → Privacy → Download my data | — |
| Correct data | The member edits their profile; otherwise staff edit via Users | Staff console |
| Moderation appeal | Read the report and decision (never reveal the reporter). Reverse if wrong: re-activate the member or un-hide the job; removed posts cannot be restored (say so) | Staff console → Reports |
| Report about something already deleted | The queue offers only **Close report**; it closes every open report about that item and tells each reporter it is no longer on the platform | Staff console → Reports |
| Suspended member asks why | Answer with the decision category, not the reporter | Staff console → Reports |
| "Different sign-in method" (409) | Verify the person controls both identities (reply from both addresses), then link the identity in `user_identities`; record actor, reason and time | SQL on the VM, audited note |
| Blocked by someone | Blocks are private; say only that they can't contact that member | — |
| Job imports stale | Check *Background processing* runs and dead letters; "Run now" on the source | [job imports](job-imports.md) |

Rules: least data access; no impersonation; every sensitive action leaves actor, reason and time (console
actions are audited automatically; for manual SQL write the note in the incident or support ticket).
Organisation "verified" badges are database-only; don't grant any until the badge's meaning is written down.
