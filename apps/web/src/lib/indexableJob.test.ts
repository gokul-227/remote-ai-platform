import { expect, it } from "vitest";
import { indexableJob, type PublicJob } from "./site";

it("requires both a recent posting and recent source confirmation", () => {
  const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
  const job = { title: "Role", company_name: "Company", description: "Details ".repeat(10),
    source: "ARBEITNOW", posted_at: ago(59), last_seen_at: ago(13) } as PublicJob;
  expect(indexableJob(job)).toBe(true);
  expect(indexableJob({ ...job, posted_at: ago(61) })).toBe(false);
  expect(indexableJob({ ...job, last_seen_at: ago(15) })).toBe(false);
  expect(indexableJob({ ...job, last_seen_at: null })).toBe(false);
});
