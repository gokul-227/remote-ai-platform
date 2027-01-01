import { expect, it } from "vitest";
import { indexableJob, type PublicJob } from "./site";

it("requires both a recent posting and recent source confirmation", () => {
  const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
  const job = { title: "Role", company_name: "Company", description: "Details ".repeat(10),
    source: "ARBEITNOW", posted_at: ago(59), source_recent: true } as PublicJob;
  expect(indexableJob(job)).toBe(true);
  expect(indexableJob({ ...job, posted_at: ago(61) })).toBe(false);
  expect(indexableJob({ ...job, source_recent: false })).toBe(false);
  expect(indexableJob({ ...job, source_recent: undefined })).toBe(false);
});
