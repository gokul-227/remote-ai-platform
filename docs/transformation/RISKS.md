# Risks

Open risks for the transformation, highest first. Review at each phase boundary.

| ID | Risk | Likelihood | Impact | Mitigation | Owner action? |
|---|---|---|---|---|---|
| R-01 | Production runs `f228c42` (verified 2026-12-12 from `/health/version`), which predates the tested security fixes ISS-27–30 (authentication and database access controls). | Resolved 2026-12-12 (`c63dc2a` live) | High | Release `origin/prod` with the existing manual procedure (`ops/deploy/manual-deploy.sh`, migration 096 has a downgrade path) after the pending image-build check. | **Yes — deploy approval** |
| R-02 | No automated release gate: GitHub Actions is disabled (D-03), so tests only guard a release when someone runs them. | High | High | A single local release-gate command that runs every suite and refuses on failure; required before each manual deploy. | No |
| R-03 | The integration branch (UI redesign, 21 commits) has not had its full E2E run since the last two merges. | Medium | Medium | Re-run the browser suite before the owner review. Needs Docker (not available on the current machine). | Docker host |
| R-04 | Lost agent work (T-05) is easy to "remember" as done. | Medium | Medium | Tracked as NOT STARTED in PHASE_STATUS. | No |
| R-05 | Very large frontend modules (`rap_collab.tsx` 3.4k lines, `rap_home.tsx` 2.7k, eight files >1.7k) make redesign changes hard to review and slow the first load of the app (`/#jobs` loads ~0.65 MB more decoded JS than the landing page). | Certain | Medium | Split per screen as each page is redesigned, then re-measure. | No |
| R-06 | AI matching quality has never been measured; product copy must not imply accuracy. | Certain | Medium | Evaluation set and feedback capture (Phase 6); `claims.test.ts` already blocks unverified claims. | No |
| R-07 | Five moderate npm advisories remain via glob 7 / ExcelJS / archiver (ISS-31). | Low | Low | Track upstream; review reachability. | No |
| R-09 | Unrelated credentials are exported in plain text in the owner's shell profile and launchd environment on the development Mac (names recorded in the session, values never written to the repo). | — | Medium | Remove and rotate at the end of the programme (D-14). | **Yes — rotation** |
| R-10 | Claude Code sessions on this machine restart frequently, killing foreground operations. | High | Medium | Long operations run detached with a return-code file; commit and push after every batch (D-13). | No |
| R-08 | Repository is public while incident notes said repositories were made private (ISS-20). Docs must never carry secrets, IPs or personal data. | — | Medium | Confirm intent; gitleaks config exists. | **Yes — confirm** |
