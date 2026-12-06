import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const init = vi.fn();
vi.mock("@sentry/browser", () => ({ init: (...a: unknown[]) => init(...a), getClient: () => undefined }));
import { ErrorReporting } from "./ErrorReporting";

describe("ErrorReporting", () => {
  it("does nothing without a DSN", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    render(<ErrorReporting />);
    expect(init).not.toHaveBeenCalled();
  });
  it("initialises without PII and strips query strings", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://abc@o1.ingest.de.sentry.io/2");
    render(<ErrorReporting />);
    const opts = init.mock.calls[0][0];
    expect(opts.sendDefaultPii).toBe(false);
    expect(opts.beforeSend({ request: { url: "https://admin.x/users?q=alice" } }).request.url).toBe("https://admin.x/users");
  });
});
