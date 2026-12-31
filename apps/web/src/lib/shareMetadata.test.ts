import { expect, it } from "vitest";
import { publicMetadata } from "./share";
import { staticSitemap } from "./sitemaps";

it("uses brand assets even for an individual public profile", () => {
  const path = "/people/00000000-0000-0000-0000-000000000001";
  const meta = publicMetadata({ title: "Profile", description: "Professional profile", path });
  expect(meta.openGraph.url).toBe(meta.alternates.canonical);
  expect(meta.openGraph.images[0].url).toBe("/opengraph-image.png");
  expect(meta.twitter.images).toEqual(["/twitter-image.png"]);
});

it("lists public support and product routes", () => {
  for (const route of ["help", "about", "contact", "pricing"])
    expect(staticSitemap()).toContain("/" + route + "</loc>");
});
