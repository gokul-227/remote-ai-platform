# Credential handling

Keep real values in the deployment secret manager or ignored local configuration. Only publish browser-safe configuration. Never include secret values in reports, fixtures, logs or generated bundles. Run Gitleaks with redaction on staged changes and all reachable history.

For suspected disclosure, identify the provider and affected environment privately. Revoke or rotate at the provider, update consumers, verify replacement access and check access logs. Coordinate any history rewrite with repository maintainers and downstream clones after rotation. No credentials were changed. Historical local environment concerns in the earlier phase tracker still require owner verification.
