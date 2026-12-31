import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { proxy } from "./proxy";

it.each([["/login", "#login"], ["/register", "#register"], ["/app/dashboard", ""]])(
  "excludes the legacy redirect %s", async (path, hash) => {
    const response = await proxy(new NextRequest("https://example.org" + path + "?from=web"));
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("https://example.org/?from=web" + hash);
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
  },
);
