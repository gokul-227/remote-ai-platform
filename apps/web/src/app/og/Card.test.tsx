// @vitest-environment node
import { expect, it, vi, afterEach } from "vitest";
import { card } from "./Card";
import { socialMetadata } from "@/lib/share";
import { sitemapIndex } from "@/lib/sitemaps";
const id = "01234567-1234-1234-1234-0123456789ab";
afterEach(() => vi.unstubAllGlobals());
it("renders a PNG from public fields for all five resource types", async () => {
  const original = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      String(url).includes("/api/v1/")
        ? Response.json({ title: "Platform design", subtitle: "Design", company_name: "Team" })
        : original(url),
    ),
  );
  for (const kind of ["jobs", "people", "companies", "groups", "events"]) {
    const path = "/" + kind + "/" + id;
    const meta = socialMetadata({ title: "Page", description: "Description", path });
    // Share tags use the static build-time artwork only (no names or other personal data in previews).
    expect(meta.openGraph.images[0].url).toBe("/opengraph-image.png");
    expect(meta.twitter.images[0]).toBe("/twitter-image.png");
    const response = await card(kind, id);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 4)]).toEqual([137, 80, 78, 71]);
  }
}, 20_000); // Draws five pictures; slow on a busy machine.
it("refuses private or malformed resources and adds community shards", async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetcher);
  expect((await card("people", id)).status).toBe(404);
  expect((await card("other", id)).status).toBe(404);
  expect((await card("groups", "../")).status).toBe(404);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const xml = sitemapIndex({ people: 0, companies: 0, jobs: 0, posts: 0, groups: 1, events: 5001 });
  expect(xml).toContain("/sitemaps/events/1.xml");
  expect(xml).toContain("/sitemaps/groups/0.xml");
});

it("checks current job visibility and renders unsupported glyphs without third-party font or emoji requests", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ title: "設計 🚀", company_name: "München" }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetcher);
  const response = await card("jobs", id);
  expect(response.headers.get("cache-control")).toBe("no-store");
  await response.arrayBuffer();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledWith(
    expect.stringContaining("/api/v1/jobs/"),
    expect.objectContaining({ cache: "no-store" }),
  );
  expect((await card("jobs", id)).status).toBe(404);
});
