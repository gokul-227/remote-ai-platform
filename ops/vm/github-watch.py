#!/usr/bin/env python3
"""GitHub repository watch: posts to Slack #security when something changes on any repo of the owner.

Runs every 5 minutes from a systemd timer on the VM (see ops/vm/github-watch.service/.timer).
Needs (in /opt/rap/github-watch.env, root-only): GITHUB_WATCH_TOKEN (fine-grained, read-only),
GITHUB_OWNER, SLACK_BOT_TOKEN, SLACK_CHANNEL_SECURITY. State is kept in /var/lib/rap-github-watch.

Alerts (HIGH = likely attack):
  HIGH  new/changed file under .github/workflows, any .ci-*.sh / megalodon / wfx file,
        new deploy key, new webhook, new collaborator, repo made public, Actions re-enabled,
        new repository, new or changed Actions secret
  INFO  any new commit on any branch (who, message), new branch, branch deleted
Reaching GitHub failing for >1h is reported once, so a silent watcher is noticed.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

API = "https://api.github.com"
TOKEN = os.environ["GITHUB_WATCH_TOKEN"]
OWNER = os.environ.get("GITHUB_OWNER", "gokul-227")
SLACK = os.environ.get("SLACK_BOT_TOKEN", "")
CHANNEL = os.environ.get("SLACK_CHANNEL_SECURITY", "")
STATE_DIR = os.environ.get("STATE_DIR", "/var/lib/rap-github-watch")
STATE = os.path.join(STATE_DIR, "state.json")
SUSPICIOUS = re.compile(r"(^|/)\.ci-[A-Za-z0-9]{6}\.sh$|megalodon|wfx|build-audit-[a-z0-9]{6}", re.I)
BAD_TEXT = re.compile(r"refresh build cache|^ci: restore$|dependency audit notes|update ci configuration", re.I)


def gh(path, default=None):
    req = urllib.request.Request(API + path, headers={
        "Authorization": f"Bearer {TOKEN}", "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "rap-github-watch"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code in (403, 404, 409) and default is not None:
            return default
        raise


def pages(path):
    out, page = [], 1
    while True:
        sep = "&" if "?" in path else "?"
        batch = gh(f"{path}{sep}per_page=100&page={page}", [])
        out += batch
        if len(batch) < 100:
            return out
        page += 1


def _suppressed():
    """SLACK_OPS_ENABLED=false or SLACK_DRY_RUN=true: print instead of posting."""
    on = os.environ.get("SLACK_OPS_ENABLED", "true").lower() in {"1", "true", "yes", "on"}
    dry = os.environ.get("SLACK_DRY_RUN", "false").lower() not in {"0", "false", "no", "off"}
    return not on or dry


def slack(lines):
    if not lines:
        return
    text = "\n".join(lines)[:3900]
    if not (SLACK and CHANNEL) or _suppressed():
        print(text)
        return
    body = json.dumps({"channel": CHANNEL, "text": text, "unfurl_links": False}).encode()
    req = urllib.request.Request("https://slack.com/api/chat.postMessage", data=body, headers={
        "Authorization": f"Bearer {SLACK}", "Content-Type": "application/json; charset=utf-8"})
    with urllib.request.urlopen(req, timeout=30) as r:
        res = json.load(r)
    if not res.get("ok"):
        print("slack error:", res, file=sys.stderr)


def snapshot():
    repos = {}
    for r in pages("/user/repos?affiliation=owner"):
        if r["owner"]["login"] != OWNER:
            continue
        full = r["full_name"]
        branches = {b["name"]: b["commit"]["sha"] for b in pages(f"/repos/{full}/branches")}
        actions = gh(f"/repos/{full}/actions/permissions", {}).get("enabled")
        repos[full] = {
            "private": r["private"],
            "branches": branches,
            "actions": actions,
            "keys": sorted(k["title"] + ":" + str(k["id"]) for k in gh(f"/repos/{full}/keys", [])),
            "hooks": sorted(h["config"].get("url", "?") for h in gh(f"/repos/{full}/hooks", [])),
            "collabs": sorted(c["login"] for c in gh(f"/repos/{full}/collaborators", [])),
            "secrets": sorted(s["name"] + "@" + s["updated_at"] for s in
                              gh(f"/repos/{full}/actions/secrets", {"secrets": []})["secrets"]),
        }
    return repos


def commit_lines(full, base, head):
    out, high = [], []
    cmp = gh(f"/repos/{full}/compare/{base}...{head}", {}) if base else {}
    commits = cmp.get("commits") or [gh(f"/repos/{full}/commits/{head}", {})]
    files = [f["filename"] for f in cmp.get("files", [])] if base else \
        [f["filename"] for f in commits[0].get("files", [])]
    for c in commits[-10:]:
        msg = (c.get("commit", {}).get("message") or "").split("\n")[0]
        who = (c.get("author") or {}).get("login") or c.get("commit", {}).get("author", {}).get("name")
        out.append(f"   • `{c.get('sha', '')[:7]}` {who}: {msg[:100]}")
        if BAD_TEXT.search(msg):
            high.append(f"commit message matches a known attack: `{msg[:80]}`")
    for f in files:
        if f.startswith(".github/workflows/") or SUSPICIOUS.search(f):
            high.append(f"touches `{f}`")
    return out, high


def diff(old, new):
    high, info = [], []
    for full, n in new.items():
        url = f"https://github.com/{full}"
        o = old.get(full)
        if o is None:
            high.append(f":rotating_light: NEW repository <{url}|{full}>")
            continue
        if o["private"] and not n["private"]:
            high.append(f":rotating_light: <{url}|{full}> was made PUBLIC")
        if not o["actions"] and n["actions"]:
            high.append(f":rotating_light: GitHub Actions was re-enabled on <{url}|{full}>")
        for field, label in (("keys", "deploy key"), ("hooks", "webhook"), ("collabs", "collaborator"),
                             ("secrets", "Actions secret")):
            for added in sorted(set(n[field]) - set(o[field])):
                high.append(f":rotating_light: <{url}|{full}> new {label}: `{added}`")
        for b, sha in n["branches"].items():
            prev = o["branches"].get(b)
            if prev == sha:
                continue
            lines, flags = commit_lines(full, prev, sha)
            head = f"{'new branch' if prev is None else 'push to'} `{b}` on <{url}|{full}>"
            if flags or SUSPICIOUS.search(b) or b.startswith("wfx") or b.startswith("mega-"):
                high.append(f":rotating_light: SUSPICIOUS {head}\n" + "\n".join(lines + [f"   ⚠ {x}" for x in flags]))
            else:
                info.append(f":information_source: {head}\n" + "\n".join(lines))
        for b in set(o["branches"]) - set(n["branches"]):
            info.append(f":wastebasket: branch `{b}` deleted on <{url}|{full}>")
    for full in set(old) - set(new):
        high.append(f":rotating_light: repository `{full}` disappeared (deleted, renamed or transferred)")
    return high, info


def main():
    os.makedirs(STATE_DIR, exist_ok=True)
    state = {}
    if os.path.exists(STATE):
        with open(STATE) as f:
            state = json.load(f)
    try:
        new = snapshot()
    except Exception as e:  # noqa: BLE001 - report, do not crash silently
        first = state.setdefault("failing_since", time.time())
        if time.time() - first > 3600 and not state.get("failure_reported"):
            slack([f":warning: GitHub watch cannot reach GitHub for over an hour: {e}"])
            state["failure_reported"] = True
        with open(STATE, "w") as f:
            json.dump(state, f)
        raise
    old = state.get("repos")
    if old is None:
        slack([f":white_check_mark: GitHub watch started: watching {len(new)} repositories of {OWNER}."])
    else:
        high, info = diff(old, new)
        if high:
            slack(["*GitHub security alert* <!channel>"] + high)
        if info:
            slack(["*GitHub activity*"] + info)
    with open(STATE, "w") as f:
        json.dump({"repos": new}, f)


if __name__ == "__main__":
    main()
