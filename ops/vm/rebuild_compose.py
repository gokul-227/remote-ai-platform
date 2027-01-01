"""Turn a production compose file into a harmless copy for rebuild-test.sh.

Reads `docker compose config --format json` on stdin, keeps the named services and removes everything that
could touch the live system or the outside: ports, container names, shared volumes and networks with a way out.
"""

import json
import sys


def harmless(config: dict, keep: list[str]) -> dict:
    services = {}
    for name in keep:
        service = config["services"][name]
        alias = service.pop("container_name", None)
        for key in ("ports", "profiles", "build", "network_mode", "extra_hosts", "blkio_config"):
            service.pop(key, None)
        service["restart"] = "no"
        service["networks"] = {"closed": {"aliases": [a for a in (name, alias) if a]}}
        needs = service.get("depends_on") or {}
        service["depends_on"] = {n: needs[n] for n in needs if n in keep}
        mounts = []
        for i, mount in enumerate(service.get("volumes") or []):
            if mount["type"] == "volume":
                mounts.append(mount)
            elif mount.get("read_only"):  # settings from the repository
                mounts.append(mount)
            else:  # live data on the host: an empty volume instead
                mounts.append({"type": "volume", "source": f"{name}-{i}", "target": mount["target"]})
        service["volumes"] = mounts
        limits = ((service.get("deploy") or {}).get("resources") or {}).get("limits") or {}
        if "cpus" in limits:
            limits["cpus"] = min(float(limits["cpus"]), 1.0)
        services[name] = service
    volumes = {m["source"]: {} for s in services.values() for m in s["volumes"] if m["type"] == "volume"}
    return {"services": services, "volumes": volumes, "networks": {"closed": {"internal": True}}}


if __name__ == "__main__":
    json.dump(harmless(json.load(sys.stdin), sys.argv[1:]), sys.stdout)
