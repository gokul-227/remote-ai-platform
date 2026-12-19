# Security policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately, either through GitHub's
**Report a vulnerability** button (Security tab → Advisories) or by email to
**contact@remoteaiplatform.com** with "Security" in the subject. Do not open a
public issue.

Include what you found, where (URL or file), how to reproduce it, and the
impact you expect. We aim to acknowledge reports within 3 working days and to
tell you what we will do about them within 10 working days.

## Rules for testing

- Use only accounts you created yourself; never access, change or delete
  other people's data.
- No denial-of-service, load testing, spam, social engineering or physical
  attacks, and no automated scanning that degrades the service.
- Stop and report as soon as you have shown the issue; do not keep or share
  any personal data you encounter.

## Supported versions

Only the version currently running at https://remoteaiplatform.com is
supported. Fixes ship through the normal dev → prod release process.

## What belongs in this repository

Publish application code, public product URLs, configuration names, synthetic fixtures and generic deployment examples. Treat everything under docs, including internal notes and evidence exports, as public.

Keep credentials, personal data, deployment identifiers, storage locations, secret-store paths, host access details, firewall rules and recovery procedures in approved private storage. See the private ops notes for environment-specific instructions. Review generated artifacts and CI logs before sharing them. If a credential was published, revoke or rotate it immediately and review history, releases, logs and caches for copies.
