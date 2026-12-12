"""Enumerate every mounted API route with its authentication/authorization dependencies.

Evidence source for docs/transformation (feature inventory, security audit). Reads the
real FastAPI route table, so it cannot drift from the code the way a hand-written list can.

    cd apps/api && .venv/bin/python ../../tools/transformation/route_audit.py [--json] [--public-writes]

Access classes, derived from the dependency tree of each route:
  admin     require_role(ADMIN) only (staff console; staff scope is enforced additionally)
  member    get_current_user / require_role(member roles)
  optional  get_optional_user (anonymous allowed, richer response when signed in)
  public    none of the above (anonymous)
Routes classed "public" that are writes are listed by --public-writes for manual review:
many are legitimately public (webhooks with signature checks, auth callbacks, health).
"""

from __future__ import annotations

import json
import os
import sys
from collections import Counter
from typing import Any

os.environ.setdefault("ENVIRONMENT", "test")
sys.path.insert(0, os.getcwd())

from fastapi.dependencies.models import Dependant  # noqa: E402
from fastapi.routing import APIRoute  # noqa: E402


def _closure(fn: Any) -> dict[str, Any]:
    code = getattr(fn, "__code__", None)
    cells = getattr(fn, "__closure__", None) or ()
    if code is None:
        return {}
    return {name: cell.cell_contents for name, cell in zip(code.co_freevars, cells, strict=False)}


def _walk(dep: Dependant, seen: set[str]) -> None:
    for sub in dep.dependencies:
        call = sub.call
        name = getattr(call, "__qualname__", getattr(call, "__name__", repr(call)))
        if name.startswith("require_role"):
            roles = _closure(call).get("allowed_roles") or ()
            labels = sorted(getattr(r, "value", str(r)) for r in roles)
            seen.add("require_role(" + ",".join(labels) + ")")
        else:
            seen.add(name)
        _walk(sub, seen)


def classify(deps: set[str]) -> str:
    if any(d.startswith("require_role(") and d == "require_role(ADMIN)" for d in deps):
        return "admin"
    if any(d.startswith("require_role(") for d in deps) or "get_current_user" in deps:
        return "member"
    if "get_optional_user" in deps:
        return "optional"
    return "public"


def _flatten(routes: list[Any], prefix: str = "", inherited: tuple[Any, ...] = ()):
    """Yield (full_path, route, include-level deps); FastAPI >=0.14x nests included routers."""
    for route in routes:
        if isinstance(route, APIRoute):
            yield prefix + route.path, route, inherited
            continue
        ctx = getattr(route, "include_context", None)
        inner = getattr(route, "original_router", None)
        if ctx is not None and inner is not None:
            extra = tuple(getattr(ctx, "dependencies", ()) or ())
            # An APIRoute's path already includes its own router's prefix.
            yield from _flatten(inner.routes, prefix + (ctx.prefix or ""), inherited + extra)


def main() -> int:
    from fastapi.dependencies.utils import get_parameterless_sub_dependant

    from app.main import app

    rows = []
    for path, route, inherited in _flatten(app.routes):
        deps: set[str] = set()
        _walk(route.dependant, deps)
        for d in inherited:
            _walk(Dependant(dependencies=[get_parameterless_sub_dependant(depends=d, path=path)]), deps)
        for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
            rows.append(
                {
                    "method": method,
                    "path": path,
                    "access": classify(deps),
                    "module": route.endpoint.__module__.replace("app.domains.", ""),
                    "deps": sorted(d for d in deps if d not in {"get_db"}),
                }
            )
    rows.sort(key=lambda r: (r["path"], r["method"]))

    if "--json" in sys.argv:
        print(json.dumps(rows, indent=1))
        return 0
    if "--idor-triage" in sys.argv:
        # Heuristic, for manual review only: signed-in routes with an id in the path whose
        # handler body never mentions the caller. Ownership may still be enforced by a
        # dependency or by a helper that receives the caller indirectly.
        import inspect
        import re

        seen_fn: set[Any] = set()
        for path, route, _ in _flatten(app.routes):
            row_access = next(r["access"] for r in rows if r["path"] == path)
            if row_access not in {"member", "optional"} or "{" not in path:
                continue
            fn = route.endpoint
            if fn in seen_fn:
                continue
            seen_fn.add(fn)
            import ast
            import textwrap

            tree = ast.parse(textwrap.dedent(inspect.getsource(fn)))
            func = next(n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)))
            params = [
                n for n, p in inspect.signature(fn).parameters.items()
                if re.search(r"\bUser\b", str(p.annotation))
            ]
            body_names = {
                node.id for stmt in func.body for node in ast.walk(stmt) if isinstance(node, ast.Name)
            }
            if params and not any(p in body_names for p in params):
                methods = ",".join(sorted(route.methods - {"HEAD", "OPTIONS"}))
                print(f"{methods:7} {path:70} {fn.__module__.replace('app.domains.', '')}.{fn.__name__}")
        return 0
    if "--public-writes" in sys.argv:
        for r in rows:
            if r["access"] == "public" and r["method"] != "GET":
                print(f'{r["method"]:6} {r["path"]:70} {r["module"]}')
        return 0

    print(f"routes (method+path): {len(rows)}")
    for access, n in Counter(r["access"] for r in rows).most_common():
        print(f"  {access:9} {n}")
    by_module = Counter(r["module"].split(".")[0] for r in rows)
    print("by domain:", ", ".join(f"{m} {n}" for m, n in sorted(by_module.items())))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
