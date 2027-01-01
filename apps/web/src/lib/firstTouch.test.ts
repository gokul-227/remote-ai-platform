import { expect, it } from "vitest";
import { landing } from "./firstTouch";

it("drops private paths, query strings, hashes and contact details", () => {
  expect(landing(new URL("https://example.org/account/private?utm_source=news&utm_campaign=a@b.co&q=x#private"),
    "https://search.example.org/path?q=private")).toEqual({ landing: "/", referrer: "search.example.org", utm_source: "news" });
});
