"""Print the generated part of docs/transformation/FEATURE_INVENTORY.md.

Joins the product catalog (tools/architecture/product.yaml: features -> screens, API ids)
with the live FastAPI route table (route_audit.py) so endpoint counts come from code.

    cd apps/api && .venv/bin/python ../../tools/transformation/feature_inventory.py
"""

from __future__ import annotations

import io
import json
import os
import sys
from collections import Counter, defaultdict
from contextlib import redirect_stdout
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("ENVIRONMENT", "test")


# Endpoint modules that are mounted by another domain's router.
ALIASES = {"projects.planning": "projects.router"}


def _stem(domain: str) -> str:
    return domain[:-3] + "y" if domain.endswith("ies") else domain.rstrip("s")


def api_id(module: str) -> str:
    """Same naming rule as tools/architecture/model.py::_router_name."""
    module = ALIASES.get(module, module)
    if module.startswith("app.core."):
        return module.rsplit(".", 1)[-1]
    parts = module.split(".")
    if len(parts) == 1:
        return parts[0]
    return parts[0] if parts[-1] == "router" else f"{parts[0]}.{parts[-1].removesuffix('_router')}"


def main() -> int:
    import route_audit

    buf = io.StringIO()
    sys.argv = [sys.argv[0], "--json"]
    with redirect_stdout(buf):
        route_audit.main()
    routes = json.loads(buf.getvalue())

    by_api: dict[str, Counter[str]] = defaultdict(Counter)
    for r in routes:
        by_api[api_id(r["module"])][r["access"]] += 1

    catalog = yaml.safe_load((ROOT / "tools/architecture/product.yaml").read_text())
    api_tests = sorted(p.stem for p in (ROOT / "apps/api/tests").glob("test_*.py"))

    claimed: set[str] = set()
    print("| Feature | Screens (hash routes) | API ids | Endpoints (member/admin/optional/public) | Backend test files (name match) |")
    print("|---|---|---|---|---|")
    for f in catalog["features"]:
        apis = f.get("api", [])
        total: Counter[str] = Counter()
        for a in apis:
            total.update(by_api.get(a, Counter()))
            claimed.add(a)
        domains = {a.split(".")[0] for a in apis}
        tests = [t for t in api_tests if any(_stem(d) in t for d in domains)]
        counts = "/".join(str(total[k]) for k in ("member", "admin", "optional", "public"))
        print(
            f"| {f['name']} | {', '.join('#' + s for s in f.get('screens', []))} | {', '.join(apis)} "
            f"| {sum(total.values())} ({counts}) | {len(tests)} |"
        )
    unclaimed = sorted(a for a in by_api if a not in claimed)
    print()
    print("Route modules not named by any catalog feature (counted by endpoint module, which can")
    print("differ from the router id the catalog uses): " + (", ".join(unclaimed) or "none"))
    print()
    print(f"Total mounted endpoints (method+path): {len(routes)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
