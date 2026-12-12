import { describe, expect, it } from "vitest";
import { topHits } from "./rap_shell";

describe("top bar live search", () => {
  it("orders people, jobs, companies, then other groups, capped", () => {
    const hits = topHits({
      engineers: [{ id: "p1", full_name: "Ana Lee" }],
      jobs: [{ id: "j1", title: "Designer" }],
      companies: [{ id: "c1", name: "Acme" }],
      groups: [{ id: "g1", title: "Design guild", route: "#group/g1" }],
      posts: [{ id: "x1", title: "Hello", route: "/posts/x1" }],
      documents: [{ id: "d1", title: "Budget", route: "#sheets/d1" }],
      files: [{ id: "f1", title: "notes.txt", route: "#files" }],
    });
    expect(hits.map((h) => h.kind)).toEqual(["Person", "Job", "Company", "Community", "Document", "File"]);
    expect(hits[0].route).toBe("#engineer/p1");
    expect(hits[4].route).toBe("#sheets/d1");
  });
  it("is empty without data", () => {
    expect(topHits(undefined)).toEqual([]);
  });
});
