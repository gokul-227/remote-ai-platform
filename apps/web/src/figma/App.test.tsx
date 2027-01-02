import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, describe, expect, it } from "vitest";
import App, { MEMBER_ROUTES } from "./App";

describe("Figma Make app", () => {
  afterEach(() => {
    window.location.hash = "";
  });

  it("renders the app shell on the default route", () => {
    render(<App />);
    expect(screen.getByRole("navigation", { name: /main navigation/i })).toBeInTheDocument();
  });

  it("follows a click that lands between the first render and the address listener", async () => {
    // A sibling's layout effect runs after App has read the address and before its own effect listens.
    const EarlyClick = () => {
      useLayoutEffect(() => window.history.replaceState(null, "", "#login"), []);
      return null;
    };
    render(
      <>
        <App />
        <EarlyClick />
      </>,
    );
    expect(await screen.findByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
  });

  it("renders the sign-in flow on #login", () => {
    window.location.hash = "#login";
    render(<App />);
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
  });

  it("asks a visitor to sign in on account pages and remembers the page", () => {
    window.location.hash = "#privacydata";
    render(<App />);
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
    expect(sessionStorage.getItem("rap-return-to")).toBe("privacydata");
  });

  it.each(["alerts", "applications", "notifications", "postjob", "profile", "files", "projects"])(
    "shows a visitor what #%s is and asks them to sign in, not a load error",
    async (route) => {
      window.location.hash = "#" + route;
      render(<App />);
      const prompt = await screen.findByRole("region", { name: MEMBER_ROUTES[route] });
      expect(within(prompt).getByRole("button", { name: "Log in" })).toBeInTheDocument();
      expect(screen.queryByText(/couldn.t load/i)).toBeNull();
      expect(sessionStorage.getItem("rap-return-to")).toBe(route);
    },
  );

  it("a shared document link keeps its own way in for a visitor", async () => {
    window.location.hash = "#docs?link=abc123";
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Open your shared document" })).toBeInTheDocument();
  });

  it("keys the signed-in banners apart, so React never sees two siblings with the same key", () => {
    const src = readFileSync(join(__dirname, "App.tsx"), "utf8");
    expect(src.match(/key=\{user\.id\}/g) ?? []).toHaveLength(0);
    expect(src).toContain("key={`signup-${user.id}`}");
    expect(src).toContain("key={`invite-${user.id}`}");
  });
});
