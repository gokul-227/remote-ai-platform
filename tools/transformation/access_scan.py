"""List member endpoints that take an object id, with the access helpers each one calls.

Phase 4 object-level access review. Rows whose "checks" column is empty name no
recognised helper and no comparison with the caller, so a person reads them first.
A helper this scan does not know is not a finding: read the route.

Run from the repo root:  apps/api/.venv/bin/python tools/transformation/access_scan.py [domain]
"""

import ast
import glob
import re
import sys

# Calls and comparisons that tie an object to the caller.
CHECK = re.compile(
    r"\b(require_[a-z_]+|_require[a-z_]*|_own[a-z_]*|_node|_can_[a-z_]+|_has_access|_invitation|_sprint_for"
    r"|task_for|access|resolve_company_for|_check_subject)\("
    r"|\.(user_id|owner_id|organizer_id|sender_id|receiver_id|author_id|candidate_user_id|worker_id|client_id)"
    r"\s*[!=]=\s*(current_user|user|viewer)\.id"
)

CALLER_HELPER = re.compile(r"\b(_[a-z][a-z_]*)\([^()]*\b(?:current_user|user|viewer|me)\b")


def scan(domain: str | None) -> list[tuple[str, str, str, str]]:
    rows = []
    pattern = f"apps/api/app/domains/{domain or '*'}/*.py"
    for path in sorted(glob.glob(pattern)):
        src = open(path).read()
        if "@router." not in src:
            continue
        tree = ast.parse(src)
        for node in tree.body:
            if not isinstance(node, ast.AsyncFunctionDef | ast.FunctionDef):
                continue
            routes = [
                d
                for d in node.decorator_list
                if isinstance(d, ast.Call)
                and isinstance(d.func, ast.Attribute)
                and d.func.attr in ("get", "post", "put", "patch", "delete")
                and d.args
                and isinstance(d.args[0], ast.Constant)
            ]
            if not routes or "{" not in routes[0].args[0].value:
                continue
            body = ast.get_source_segment(src, node) or ""
            checks = {m.group(1) or m.group(2) for m in CHECK.finditer(body)}
            # Any private helper handed the caller is listed too; read it to confirm it checks.
            checks |= {f"{m.group(1)}?" for m in CALLER_HELPER.finditer(body)}
            checks = sorted(checks)
            rows.append(
                (routes[0].func.attr.upper(), routes[0].args[0].value, f"{path.split('/')[-2]}.{node.name}", ",".join(checks))
            )
    return rows


if __name__ == "__main__":
    rows = scan(sys.argv[1] if len(sys.argv) > 1 else None)
    unchecked = [r for r in rows if not r[3]]
    for method, route, where, checks in rows:
        print(f"{method:6} {route:58} {where:45} {checks or '-- read this route --'}")
    print(f"\n{len(rows)} id-taking routes; {len(unchecked)} with no recognised check")
