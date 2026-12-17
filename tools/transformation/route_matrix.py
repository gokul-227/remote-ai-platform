"""Build the route review ledger from the repository root with Python 3.11+."""

import re
import subprocess
from datetime import UTC, datetime
from pathlib import Path

paths = subprocess.check_output(["git", "ls-files"], text=True).splitlines()


def read(path):
    return Path(path).read_text()


apps = "apps/web/src/figma/"
app = read(apps + "App.tsx")
reg = app.split("const REG:")[1].split("\n};")[0]
web = dict(re.findall(r"^  (\w+): (.*)", reg, re.MULTILINE))
auth = re.findall(
    r'"(\w+)"', read(apps + "live.ts").split("const AUTH_ROUTES =")[1].split(";")[0]
)
ids = re.findall(
    r"^  (\w+):", app.split("const ID_ROUTES:")[1].split("\n};")[0], re.MULTILINE
)
labels = dict(
    re.findall(r'\["([a-z]+)", "([^"]+)", "[a-z]+"\]', read(apps + "rap_shell.tsx"))
)
staff = (
    read("apps/admin/src/console/Console.tsx")
    .split("const SECTIONS:")[1]
    .split("\n];")[0]
)
console = (
    read("apps/admin/src/console/Console.test.tsx")
    .split("const routes = [")[1]
    .split("\n];")[0]
)
tested = set(re.findall(r'\["(\w+)",', console))
pages = [p for p in paths if re.fullmatch("apps/(web|admin)/src/app/(.*/)?page.tsx", p)]
handlers = [
    p for p in paths if re.fullmatch("apps/(web|admin)/src/app/(.*/)?route.ts", p)
]
specs = {
    Path(p).name.split(".spec")[0]: read(p)
    for p in paths
    if p.startswith("tests/e2e/tests/") and p.endswith(".spec.ts")
}


def evidence(s):
    hits = [name for name, text in specs.items() if re.search(s, text)]
    return (
        ", ".join(hits[:3])
        + (" and " + str(len(hits) - 3) + " more" if len(hits) > 3 else "")
        or "—"
    )


staffrows = []
for line in staff.splitlines():
    m = re.match('    name: "(.+)",', line)
    if m:
        section = m[1]
    for k, title in re.findall(r'\["([^"]+)", "([^"]+)", "[^"]+"\]', line):
        staffrows.append((k, section, title))
assert {k for k, _, _ in staffrows} == tested
assert len(web) == len(re.findall(r"^  [A-Za-z]+:", reg, re.MULTILINE))
assert len(staffrows) == len(tested)
legacy = (
    read("apps/web/src/app/[...slug]/page.tsx")
    .split("const ROUTES:")[1]
    .split("\n];")[0]
)
aliases = re.findall(r'\[\s*/\^(.*?)\$/[,]\s*"([^"]*)"', legacy)
assert len(aliases) == legacy.count("/^")
out = Path("docs/audit/ROUTE_VERIFICATION_MATRIX.md")
out.parent.mkdir(parents=True, exist_ok=True)
with out.open("w") as f:

    def p(s):
        print(s, file=f)

    p(f"""# Route discovery and verification matrix

{datetime.now(UTC).strftime("%d %B %Y")} · local source review

| Surface | Count | Source |
|---|---:|---|
| Next.js page templates | {len(pages)} | Both app directories, including their roots |
| Next.js request handlers | {len(handlers)} | Web route.ts files |
| Web screens | {len(web)} | App.tsx REG |
| Authentication screens | {len(auth)} | live.ts AUTH_ROUTES |
| Staff screens | {len(staffrows)} | Console.tsx SECTIONS |
| Legacy URL patterns | {len(aliases)} | Web catch-all page |

The same journey can span multiple rows. Dynamic paths represent templates. The inventory includes both root pages, which a recursive glob restricted to nested directories can miss.

**How to read the evidence.** The browser column lists up to three filenames from {len(specs)} Playwright specs in tests/e2e/tests, omitting .spec.ts. Literal fragment or path mentions are leads for review. They may occur in setup, comments or assertions. A dash means no literal match. Dynamic navigation and component tests may provide additional coverage. Each unchecked item requires a successful desktop and mobile journey, keyboard review, error handling and server-side persistence or access checks where applicable. No live workflow is certified by this matrix.

## Next.js paths

Verify direct entry, title, canonical or indexing controls, accessible navigation and unknown resource handling. For callbacks check invalid or expired state and successful return navigation. For handlers verify response format and caching.

| Review | App | Path | Type | Browser references |
|---|---|---|---|---|""")
    for path in pages + handlers:
        name = path.split("/")[1]
        route = "/" + path.split("/src/app/")[1].removesuffix(Path(path).name).rstrip(
            "/"
        )
        match = re.escape(route.split("[")[0])
        refs = (
            evidence(
                '["\x27\x60]' + match + ("" if "[" in route else '(?=["\x27\x60?#])')
            )
            if name == "web" and route != "/[...slug]"
            else "—"
        )
        p(
            f"| ☐ | {name} | `{route}` | {'Page' if path in pages else 'Handler'} | {refs} |"
        )
    p("""
## Web and authentication

Shell labels are literal navigation tuples in rap_shell.tsx. A contextual entry needs a discoverability check. For detail routes verify reload, invalid IDs and permission changes. Anonymous #home and #feed resolve to job discovery. The #admin entry links to the separate console.

| Review | Route | Component | Shell label or entry | Browser references |
|---|---|---|---|---|""")
    for k, v in sorted({**web, **dict.fromkeys(auth, "AuthFlow")}.items()):
        name = re.search(r"\b[A-Z]\w+", v)
        label = (
            "Authentication" if k in auth else labels.get(k, "Check contextual entry")
        )
        detail = (
            "/<id>"
            if k in ids
            else "[/<id>]"
            if k in ("docs", "sheets", "slides")
            else ""
        )
        if k == "sharedfile":
            detail = "/<token>"
        p(
            f"| ☐ | `#{k}{detail}` | {name[0] if name else 'Repositories / GithubConnect'} | {label} | {evidence('#' + k + r'(?![a-zA-Z0-9_-])')} |"
        )
    p("""
## Staff console

Each key below appears in the parameterized Console.test.tsx suite. It renders a staff session with offline requests and checks the screen heading and retry control except on integrations, where it checks the heading. A separate test denies nonstaff access. Verify successful reads, restricted staff scopes, confirmations, audit records and post-action refresh separately in an isolated environment.

| Review | Section | Navigation label | Route | Component test |
|---|---|---|---|---|""")
    for k, section, title in staffrows:
        p(
            f"| ☐ | {section} | {title} | `#{k}` | {'Heading' if k == 'integrations' else 'Heading and retry'} |"
        )
    p("""
## Compatibility routes

Patterns omit outer anchors. Verify route precedence with concrete Next.js pages, especially /jobs/new, /companies/[id] and /auth/callback. A capture reference carries the prior resource into the destination. Test unknown URLs for a real 404.

| Review | Old path pattern | Intended fragment |
|---|---|---|""")
    for src, target in aliases:
        src = src.replace("\\/", "/").replace("|", "&#124;")
        p(f"| ☐ | <code>/{src}</code> | `#{target or 'original path'}` |")
print(out)
assert out.read_text().count("☐") == sum(
    map(len, [pages, handlers, web, auth, staffrows, aliases])
)
