// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { internalPublicReadHeaders } from "./internalPublicRead";
afterEach(() => vi.unstubAllEnvs());
it("sends a runtime credential only with an internal API target", () => {
  vi.stubEnv("INTERNAL_PUBLIC_READ_TOKEN", "a".repeat(32));
  vi.stubEnv("API_INTERNAL_URL", "");
  expect(internalPublicReadHeaders()).toEqual({});
  vi.stubEnv("API_INTERNAL_URL", "http://api:8000");
  expect(internalPublicReadHeaders()).toEqual({ "x-rap-public-read-token": "a".repeat(32) });
  vi.stubEnv("INTERNAL_PUBLIC_READ_TOKEN", "short");
  expect(internalPublicReadHeaders()).toEqual({});
});
