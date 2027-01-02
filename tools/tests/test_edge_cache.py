"""F064: the edge-cache rule in the Caddyfile can only mark signed-out HTML public.

ops/deploy/edge-cache-check.sh runs the same snippet in Caddy (Docker); these checks need nothing
and pin the guards that keep a signed-in answer from ever being cached at Cloudflare.
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CADDY = (ROOT / "infra/docker/Caddyfile").read_text()


def snippet(name: str) -> str:
    match = re.search(rf"^\({name}\) \{{\n(.*?)^\}}$", CADDY, re.S | re.M)
    assert match, f"({name}) snippet missing"
    return match.group(1)


def test_only_requests_without_cookie_or_authorization_can_be_public():
    rule = snippet("edge_cache")
    matcher = rule[rule.index("@edge_cacheable {") : rule.index("}", rule.index("@edge_cacheable {"))]
    assert "method GET HEAD" in matcher
    assert "not header Cookie *" in matcher
    assert "not header Authorization *" in matcher
    # The public header is set only through this matcher: on a 200 HTML answer, and on the 304 of a page that
    # Next already marked public for a year (else the edge keeps an old page that long).
    assert rule.count('Cache-Control "public') == rule.count("header @edge_cacheable {") == 2
    assert re.search(r"match \{\s*status 304\s*header Cache-Control \*s-maxage=31536000\*\s*\}", rule)
    assert "header @edge_cacheable {" in rule
    assert re.search(r"match \{\s*status 200\s*header Content-Type text/html\*\s*\}", rule)
    assert '+Vary "Cookie, Authorization"' in rule


def test_member_and_staff_paths_are_never_public():
    rule = snippet("edge_cache")
    excluded = re.search(r"not path (.+)", rule)
    assert excluded
    paths = set(excluded.group(1).split())
    for path in ("/api/*", "/_next/*", "/auth/*", "/admin*", "/invite*", "/contacts*", "/settings*",
                 "/messages*", "/payments*", "/contracts*", "/projects*", "/notifications*", "/search*"):
        assert path in paths


def test_the_web_host_uses_both_snippets_and_no_other_public_html_header():
    web = CADDY[CADDY.index("{$WEB_HOST:remoteaiplatform.com} {") :]
    web = web[: web.index("\n}\n")]
    assert "import kept_chunks" in web
    assert "import edge_cache" in web
    assert "s-maxage" not in web  # Nothing outside the snippet can mark pages public.


def test_earlier_release_chunks_are_kept_for_cached_pages():
    compose = (ROOT / "infra/docker/docker-compose.prod.yml").read_text()
    assert "next_static:/next-static" in compose
    assert "next_static:/srv/next-static:ro" in compose
    assert "cp -R apps/web/.next/static/. /next-static/_next/static/" in compose
    assert "root /srv/next-static" in snippet("kept_chunks")
