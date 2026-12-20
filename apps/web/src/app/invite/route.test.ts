import { expect, it } from "vitest";
import { GET } from "./route";

it.each([
  ["?token=abc_123&extra=x", "/#network?invite=abc_123"],
  ["?invite=abc-123", "/#network?invite=abc-123"],
  ["?ref=" + "a".repeat(24), "/join?ref=" + "a".repeat(24)],
  ["?token=https://example.com", "/join"],
])("routes direct invites locally without caching %s", (query, expected) => {
  const response = GET(new Request("https://example.org/invite" + query));
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(expected);
  expect(response.headers.get("cache-control")).toBe("no-store");
});
