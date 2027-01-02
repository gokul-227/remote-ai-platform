#!/usr/bin/env bash
# F064: run the Caddyfile's (edge_cache) and (kept_chunks) snippets in a stock Caddy container
# against a stand-in for Next, and check which answers Cloudflare may cache. Signed-in requests
# (a Cookie or Authorization header), member paths, errors and non-HTML must never be public.
#   ops/deploy/edge-cache-check.sh        (Docker; run through tools/heavy.sh on shared machines)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
snippet() { awk -v name="($1) {" '$0 == name {p=1} p {print} p && $0 == "}" {exit}' infra/docker/Caddyfile; }
dir=$(mktemp -d)
trap 'docker rm -f "${id:-}" >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
{
  printf '{\n\tadmin off\n\tauto_https off\n}\n'
  snippet kept_chunks
  snippet edge_cache
  cat <<'CONF'
:8080 {
	import kept_chunks
	import edge_cache
	reverse_proxy 127.0.0.1:8081
}
:8081 {
	header Cache-Control "private, no-cache, no-store, max-age=0, must-revalidate"
	@json path /api/v1/jobs /page.json
	handle @json {
		header Content-Type application/json
		respond "{}" 200
	}
	handle /broken {
		header Content-Type "text/html; charset=utf-8"
		respond "boom" 500
	}
	handle /_next/static/* {
		respond "from next" 200
	}
	handle /unchanged {
		header Cache-Control "s-maxage=31536000"
		respond 304
	}
	handle /unchanged-private {
		respond 304
	}
	handle {
		header Content-Type "text/html; charset=utf-8"
		respond "<html></html>" 200
	}
}
CONF
} >"$dir/Caddyfile"
mkdir -p "$dir/static/_next/static/chunks"
echo "old release" >"$dir/static/_next/static/chunks/old.js"
id=$(docker run -d -v "$dir/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$dir/static:/srv/next-static:ro" caddy:2-alpine)
for _ in $(seq 20); do docker exec "$id" wget -qO- http://127.0.0.1:8080/ >/dev/null 2>&1 && break; sleep 0.5; done
# wget exits non-zero on error statuses (the 500 case); its headers are still printed.
headers() { { docker exec "$id" wget -S -O /dev/null "$@" 2>&1 || true; } | tr -d '\r'; }
cc() { headers "$@" | sed -n 's/^ *Cache-Control: //Ip' | sed -n 1p; }
fail=0
expect() { # expect <public|private|immutable> <description> <wget args...>
  local want=$1 what=$2; shift 2
  local got
  # BusyBox wget hides the headers of a 304: those are read straight from the socket.
  if [[ $1 == raw ]]; then
    got=$(docker exec "$id" sh -c "(printf 'GET $2 HTTP/1.1\\r\\nHost: x\\r\\nConnection: close\\r\\n\\r\\n'; sleep 1) | nc 127.0.0.1 8080" | tr -d '\r' | sed -n 's/^Cache-Control: //Ip' | sed -n 1p)
  else
    got=$(cc "$@")
  fi
  local ok=0
  case $want in
    public) [[ $got == *"s-maxage=300"* && $got == *"stale-while-revalidate"* && $got == public* ]] && ok=1 ;;
    private) [[ $got != *public* && $got != *s-maxage* ]] && ok=1 ;;
    immutable) [[ $got == *immutable* ]] && ok=1 ;;
  esac
  if (( ok )); then echo "ok   $what: $got"; else echo "FAIL $what: $got"; fail=1; fi
}
expect public "signed-out public page" http://127.0.0.1:8080/remote-jobs/python
expect public "signed-out job page" http://127.0.0.1:8080/jobs/8d1c2b9e-0c1d-4f8e-9a57-0c8d6a2b1f00
expect public "unchanged public page (304)" raw /unchanged
expect private "unchanged private page (304)" raw /unchanged-private
expect private "same page with a session cookie" --header "Cookie: sb-access-token=x" http://127.0.0.1:8080/remote-jobs/python
expect private "same page with any cookie" --header "Cookie: theme=dark" http://127.0.0.1:8080/remote-jobs/python
expect private "same page with a bearer token" --header "Authorization: Bearer x" http://127.0.0.1:8080/remote-jobs/python
expect private "member path" http://127.0.0.1:8080/settings/profile
expect private "invite path" http://127.0.0.1:8080/invite/abc
expect private "server error" http://127.0.0.1:8080/broken
expect private "JSON through the web host" http://127.0.0.1:8080/page.json
expect immutable "chunk of an earlier release" http://127.0.0.1:8080/_next/static/chunks/old.js
body=$(docker exec "$id" wget -qO- http://127.0.0.1:8080/_next/static/chunks/new.js)
[[ $body == "from next" ]] && echo "ok   chunk not on the volume comes from Next" || { echo "FAIL chunk fallback: $body"; fail=1; }
vary=$(headers http://127.0.0.1:8080/remote-jobs/python | sed -n "s/^ *Vary: //Ip" | tr "\n" " ")
[[ $vary == *Cookie* && $vary == *Authorization* ]] && echo "ok   Vary: $vary" || { echo "FAIL Vary: $vary"; fail=1; }
exit $fail
