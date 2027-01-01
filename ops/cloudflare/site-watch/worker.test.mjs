// node --test ops/cloudflare/site-watch/worker.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { run, SITES } from "./worker.js";

const noWait = async () => {};
function setup(bad, slackOk = true) {
  const kv = new Map(), sent = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("slack.com")) return sent.push(JSON.parse(init.body).text), Response.json({ ok: slackOk });
    const n = bad.get(url) ?? 0;
    if (n > 0) return bad.set(url, n - 1), new Response("x", { status: 502 });
    return new Response("ok");
  };
  const env = { SLACK_BOT_TOKEN: "t", SLACK_CHANNEL: "c", STATE: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) } };
  return { env, kv, sent };
}
test("one message down, silence while down, one message back", async () => {
  const bad = new Map([[SITES[2][1], 4]]), s = setup(bad);
  await run(s.env, new Date(0), noWait);
  await run(s.env, new Date(300000), noWait);
  assert.equal(s.sent.length, 1);
  assert.match(s.sent[0], /Meet Date Party is down: status 502/);
  await run(s.env, new Date(600000), noWait);
  assert.match(s.sent[1], /is back .*down since 1970-01-01 00:00 UTC/);
  await run(s.env, new Date(900000), noWait);
  assert.equal(s.sent.length, 2);
});
test("a single failed request raises no alarm", async () => {
  const s = setup(new Map([[SITES[0][1], 1]]));
  await run(s.env, new Date(0), noWait);
  assert.equal(s.sent.length, 0);
});
test("a refused Slack message is tried again", async () => {
  const s = setup(new Map([[SITES[0][1], 9]]), false);
  await run(s.env, new Date(0), noWait);
  await run(s.env, new Date(1), noWait);
  assert.equal(s.sent.length, 2);
  assert.equal(s.kv.size, 0);
});
