"""Credential-scoped SSR reads; never trust public IP or forwarded headers."""

import hmac
import os
import re

from starlette.requests import Request

_UUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
_PUBLIC_READ = re.compile(
    rf"/api/v1/(?:jobs(?:/{_UUID}(?:/availability|/alternatives)?|/training-groups|/company/{_UUID}|/sitemap-entries|/sitemap-bucket|/landing-snapshot|/employer-sitemap|/landing-count|/landing-stats|/employers(?:/[a-z0-9-]{{1,80}})?)?"
    rf"|public/(?:sitemap-counts|sitemap-entries|posts/{_UUID}|preview/(?:people|companies|events|groups)/{_UUID})"
    rf"|(?:engineers|companies)/{_UUID})"
)


def trusted_public_read(request: Request) -> bool:
    token = os.environ.get("INTERNAL_PUBLIC_READ_TOKEN", "")
    supplied = request.headers.get("x-rap-public-read-token", "")
    return (
        request.method == "GET"
        and _PUBLIC_READ.fullmatch(request.url.path) is not None
        and len(token) >= 32
        and hmac.compare_digest(token.encode(), supplied.encode())
    )
