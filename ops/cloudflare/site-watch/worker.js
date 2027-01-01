// Cloudflare Worker "site-watch" (deployed copy of this file; edit here, then upload with the settings below).
// Checks the three public sites from outside the server and posts to Slack once when a site goes down and once
// when it is back. Only the site name, status and time are sent.
// Cron: "*/5 * * * *". Bindings: STATE (KV namespace), SLACK_BOT_TOKEN (secret), SLACK_CHANNEL (text).
// Workers Free only: 288 runs a day; KV is written only when a site changes state. Past a free limit it stops, it never bills.
export const SITES = [
  ["Remote AI Platform", "https://remoteaiplatform.com/"],
  ["Remote AI Platform API", "https://api.remoteaiplatform.com/health/ready"],
  ["Meet Date Party", "https://meet-date-party.com/api/health"],
  ["AI Software Modernizer", "https://ai-software-modernizer.com/health/ready"],
];
const RETRY_MS = 20000;

async function once(url) {
  try {
    const r = await fetch(url, {
      headers: { "user-agent": "site-watch/1", "cache-control": "no-cache" },
      signal: AbortSignal.timeout(20000),
    });
    await r.body?.cancel();
    return r.ok ? null : `status ${r.status}`;
  } catch (e) {
    return e && e.name === "TimeoutError" ? "no answer in 20 s" : "no connection";
  }
}

// Down only after two failures in a row, so a deploy or one lost request raises no alarm.
export async function problem(url, wait = (ms) => new Promise((r) => setTimeout(r, ms))) {
  if (!(await once(url))) return null;
  await wait(RETRY_MS);
  return once(url);
}

async function post(env, text) {
  const r = await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.SLACK_BOT_TOKEN, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ channel: env.SLACK_CHANNEL, text, unfurl_links: false }),
  });
  return (await r.json()).ok === true;
}

export async function run(env, now = new Date(), wait) {
  await Promise.all(
    SITES.map(async ([name, url]) => {
      const [why, since] = await Promise.all([problem(url, wait), env.STATE.get(name)]);
      const at = now.toISOString().slice(0, 16).replace("T", " ") + " UTC";
      // State changes only after Slack accepted the message, so a failed post is tried again in 5 minutes.
      if (why && !since) {
        if (await post(env, `:red_circle: ${name} is down: ${why} (${at})`)) await env.STATE.put(name, at);
      } else if (!why && since) {
        if (await post(env, `:large_green_circle: ${name} is back (${at}), down since ${since}`)) await env.STATE.delete(name);
      }
    }),
  );
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env, new Date(event.scheduledTime)));
  },
  async fetch() {
    return new Response("Not found", { status: 404 });
  },
};
