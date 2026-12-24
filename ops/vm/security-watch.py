#!/usr/bin/env python3
"""VM security watch -> Slack #security.

  security-watch.py ssh     every 5 min: alert on SSH logins from outside the home ranges, and on
                            bursts of failed logins; also on changes to authorized_keys / sudoers / users.
  security-watch.py weekly  Monday summary: failed SSH logins, Dependabot alerts, token expiry,
                            backup age, disk, certificate expiry, pending OS security updates.

Env (/opt/rap/github-watch.env): SLACK_BOT_TOKEN, SLACK_CHANNEL_SECURITY, GITHUB_WATCH_TOKEN,
GITHUB_OWNER; TRUSTED_SSH_PREFIXES (comma list of the owner's address prefixes; kept only in that
file, never in the repo -- when unset, every SSH login is reported).
"""
import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys
import urllib.request

STATE = "/var/lib/rap-github-watch/security-state.json"
TRUSTED = [p.strip() for p in os.environ.get("TRUSTED_SSH_PREFIXES", "").split(",") if p.strip()]
WATCH_FILES = ["/home/opc/.ssh/authorized_keys", "/root/.ssh/authorized_keys", "/etc/passwd",
               "/etc/sudoers", "/etc/ssh/sshd_config"] + \
    [os.path.join("/etc/sudoers.d", f) for f in sorted(os.listdir("/etc/sudoers.d"))] + \
    [os.path.join(d, f) for d in ("/etc/ssh/sshd_config.d", "/etc/fail2ban/jail.d") if os.path.isdir(d)
     for f in sorted(os.listdir(d))]
TOKEN_EXPIRY = {"GitHub watch token (rap-security-watch)": "2027-02-25"}


def slack(text):
    tok, ch = os.environ.get("SLACK_BOT_TOKEN"), os.environ.get("SLACK_CHANNEL_SECURITY")
    if not (tok and ch):
        print(text)
        return
    req = urllib.request.Request("https://slack.com/api/chat.postMessage",
                                 data=json.dumps({"channel": ch, "text": text[:3900]}).encode(),
                                 headers={"Authorization": f"Bearer {tok}",
                                          "Content-Type": "application/json; charset=utf-8"})
    with urllib.request.urlopen(req, timeout=30) as r:
        if not json.load(r).get("ok"):
            print("slack error", file=sys.stderr)


def sh(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True).stdout


def load():
    try:
        with open(STATE) as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def save(s):
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    with open(STATE, "w") as f:
        json.dump(s, f)


def digest(path):
    try:
        with open(path, "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()
    except OSError:
        return "missing"


def ssh_check():
    s = load()
    cursor = s.get("cursor")
    args = f"--after-cursor='{cursor}'" if cursor else "--since=-10min"
    out = sh(f"journalctl -u sshd {args} --no-pager -o json --show-cursor")
    alerts, failed = [], {}
    for line in out.splitlines():
        if line.startswith("-- cursor:"):
            s["cursor"] = line.split(":", 1)[1].strip()
            continue
        try:
            msg = json.loads(line).get("MESSAGE", "")
        except ValueError:
            continue
        m = re.search(r"Accepted (\w+) for (\S+) from ([\d.:a-f]+)", msg)
        if m and not any(m.group(3).startswith(p) for p in TRUSTED):
            alerts.append(f":rotating_light: SSH login to the production VM as `{m.group(2)}` "
                          f"from `{m.group(3)}` ({m.group(1)}) — not a known home address")
        f = re.search(r"Failed \w+ for (?:invalid user )?\S+ from ([\d.:a-f]+)", msg)
        if f:
            failed[f.group(1)] = failed.get(f.group(1), 0) + 1
    for ip, n in failed.items():
        if n >= 50:
            alerts.append(f":warning: {n} failed SSH logins from `{ip}` in 5 minutes")
    hashes = {p: digest(p) for p in WATCH_FILES}
    for p, h in hashes.items():
        if p in s.get("files", {}) and s["files"][p] != h:
            alerts.append(f":rotating_light: `{p}` changed on the production VM")
    s["files"] = hashes
    if alerts:
        slack("*VM security alert* <!channel>\n" + "\n".join(alerts))
    save(s)


def gh(path):
    req = urllib.request.Request("https://api.github.com" + path, headers={
        "Authorization": f"Bearer {os.environ['GITHUB_WATCH_TOKEN']}", "User-Agent": "rap-security-watch",
        "Accept": "application/vnd.github+json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    except Exception:  # noqa: BLE001
        return []


def weekly():
    lines = ["*Weekly security summary*"]
    failed = sh("journalctl -u sshd --since=-7d --no-pager | grep -c 'Failed\\|Invalid user'").strip()
    accepted = sh("journalctl -u sshd --since=-7d --no-pager | grep -o 'Accepted [a-z]* for [a-z]* from [0-9.]*'"
                  " | awk '{print $NF}' | sort | uniq -c | sort -rn | head -5").strip()
    lines.append(f"• SSH: {failed or 0} failed attempts (bots); successful logins by address:\n```{accepted or 'none'}```")
    owner = os.environ.get("GITHUB_OWNER", "gokul-227")
    total = 0
    for r in gh(f"/user/repos?affiliation=owner&per_page=100"):
        alerts = gh(f"/repos/{r['full_name']}/dependabot/alerts?state=open&per_page=100")
        if isinstance(alerts, list) and alerts:
            total += len(alerts)
    lines.append(f"• Open Dependabot alerts across {owner}'s repos: {total}")
    today = dt.date.today()
    for name, exp in TOKEN_EXPIRY.items():
        days = (dt.date.fromisoformat(exp) - today).days
        lines.append(f"• {name}: expires in {days} days" + (" :warning: renew now" if days < 21 else ""))
    backup = sh("systemctl show rap-backup.service -p ExecMainExitTimestamp -p ExecMainStatus --value").split("\n")
    lines.append(f"• Last backup: {backup[1] if len(backup) > 1 else '?'} (exit {backup[0] or '?'})")
    disk = sh("df -h / | awk 'NR==2{print $5\" used of \"$2}'").strip()
    lines.append(f"• Disk: {disk}")
    for host in ("remoteaiplatform.com", "api.remoteaiplatform.com", "admin.remoteaiplatform.com"):
        end = sh(f"echo | timeout 10 openssl s_client -servername {host} -connect {host}:443 2>/dev/null"
                 " | openssl x509 -noout -enddate | cut -d= -f2").strip()
        if end:
            days = (dt.datetime.strptime(end, "%b %d %H:%M:%S %Y %Z").date() - today).days
            lines.append(f"• TLS {host}: {days} days left" + (" :warning:" if days < 14 else ""))
    upd = sh("dnf -q updateinfo list --security 2>/dev/null | wc -l").strip()
    lines.append(f"• Pending OS security updates: {upd or '?'}")
    slack("\n".join(lines))


if __name__ == "__main__":
    {"ssh": ssh_check, "weekly": weekly}[sys.argv[1]]()
