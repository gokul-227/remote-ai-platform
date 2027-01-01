import json
import re


def first_touch(raw: str | None) -> dict[str, str]:
    if not raw or len(raw) > 600:
        return {}
    try:
        data = json.loads(raw)
    except ValueError:
        return {}
    if not isinstance(data, dict):
        return {}
    patterns = {
        "landing": r"/(?:jobs/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|"
        r"remote-jobs(?:/[a-z0-9-]{1,60}){0,2}|ai-training-jobs|signup|register|pricing)?",
        "referrer": r"(?:[a-z0-9-]+\.)+[a-z]{2,}",
        **dict.fromkeys(("utm_source", "utm_medium", "utm_campaign"), r"[a-z][a-z0-9_-]{0,47}"),
    }
    result = {}
    for key, pattern in patterns.items():
        value = data.get(key)
        if not isinstance(value, str) or not re.fullmatch(pattern, value, re.ASCII | re.I):
            continue
        if key == "referrer" and (len(value) > 100 or value.lower().endswith("remoteaiplatform.com")):
            continue
        if not value.startswith("/jobs/") and re.search(r"\d{6}", value):
            continue
        result[key] = value
    return result
