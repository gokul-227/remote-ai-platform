import { describe, expect, it } from "vitest";
import { topicsForJob } from "./seo";

describe("topicsForJob", () => {
  it("does not assign DevOps from skills inferred from a non-engineering description", () => {
    const topics = topicsForJob({
      id: "job-1",
      title: "Partner Event Manager",
      company_name: "CrowdStrike",
      description: "",
      skills: ["DevOps"],
    });
    expect(topics.some((topic) => topic.slug === "devops")).toBe(false);
  });
});
