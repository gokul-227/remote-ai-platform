import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Art, PLACE_CAT, artForIcon } from "@/components/Art";

describe("empty screens draw their own scene", () => {
  it("gives Payments, Deliveries, Reviews, Work diary, Offers, Talent pools and Invitations different pictures", () => {
    const icons = ["payments", "deliveries", "reviews", "diary", "offers", "pools", "invites", "users"];
    const scenes = icons.map(artForIcon);
    expect(new Set(scenes).size).toBe(icons.length);
    for (const s of scenes) expect(PLACE_CAT[s]).toBeTruthy();
  });

  it("splits the empty drawing into layers that can float, with the place colour on the card", () => {
    const html = renderToStaticMarkup(<Art name="payments" className="rap-empty-art" />);
    expect(html).toContain('data-cat="emerald"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/rap-art-l1/);
    expect(html).toMatch(/rap-art-l2/);
  });
});
