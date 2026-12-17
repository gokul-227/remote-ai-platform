import { expect, it } from "vitest";
import { findTools } from "./rap_shell";

const routes = (query: string) => findTools(query).flatMap((group) => group.items.map(([route]) => route));

it("supports task words and the tools previously behind contextual buttons", () => {
  expect(routes("upload resume")).toContain("onboarding");
  expect(routes("  GitHub ")).toContain("repos");
  expect(routes("delete account")).toContain("privacydata");
  expect(routes("jobs post")).toContain("postjob");
  expect(routes("AI-matched")).toEqual(expect.arrayContaining(["recs", "freelancework"]));
  expect(routes("inexistent-tool")).toEqual([]);
  const all = routes("");
  expect(new Set(all).size).toBe(all.length);
  expect(all).not.toContain("admin");
});
