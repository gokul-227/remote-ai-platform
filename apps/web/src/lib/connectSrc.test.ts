import { describe, expect, it } from "vitest";
import { connectSrc } from "./connectSrc";

describe("connectSrc", () => {
  it("lists no Supabase host when the build does not use Supabase", () => {
    const value = connectSrc({ NEXT_PUBLIC_API_URL: "https://api.example.test", NEXT_PUBLIC_AUTH_PROVIDER: "workos" });
    expect(value).toBe("connect-src 'self' https://api.github.com https://api.example.test");
    expect(value).not.toMatch(/supabase/);
  });

  it("never allows a placeholder host", () => {
    expect(connectSrc({ NEXT_PUBLIC_SUPABASE_URL: "https://placeholder.supabase.co" })).not.toMatch(/placeholder/);
  });

  it("keeps a real Supabase project and the Sentry ingest origin", () => {
    const value = connectSrc({
      NEXT_PUBLIC_API_URL: "https://api.example.test",
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      NEXT_PUBLIC_SENTRY_DSN: "https://key@errors.example.test/1",
    });
    expect(value).toContain("https://abc.supabase.co");
    expect(value).toContain("https://errors.example.test");
  });
});
