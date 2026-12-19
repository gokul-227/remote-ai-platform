# Public repository hardening report

## Findings and changes

- High — Deployment configuration and operations documentation contained environment-specific host, storage, network and access details. Replaced these with placeholders or references to private ops notes across infrastructure, operations and internal runbooks.
- High — Production compose and deployment examples exposed service ports and environment-specific identifiers. Restricted published bindings to loopback where applicable and replaced example values with conspicuously synthetic placeholders.
- Medium — CI workflows needed tighter permission scopes and safer event handling. Added least-privilege workflow permissions and adjusted deploy workflow protections and shell inputs where applicable.
- Medium — Public security guidance was incomplete. Updated `SECURITY.md` to clarify that source, configuration names, synthetic fixtures and generic examples are public while deployment details and credentials belong in private storage.
- Medium — Notification push handling and deployment contract checks were hardened; added regression coverage for those cases.

## Owner or server-side follow-up

- Review and rotate any credentials that may have appeared in earlier repository history, releases, CI logs or caches. Working tree cleanup does not rewrite history.
- Confirm GitHub environment protection rules and self-hosted runner configuration in repository settings; YAML cannot enforce those settings by itself.
- Review production firewall, IAM, object storage, secret-store and host access configuration privately. No live infrastructure was accessed or changed.

## Verification

- `git diff --check`: passed.
- API pytest: started with the requested command; execution was still running at the last observed output (about 16% complete), so no final result is available.
- Ruff, mypy and web checks: not run in this pass.
