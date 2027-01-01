import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { At, Badge, fmt, relTime, toneOf } from "./kit";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client", () => ({ api, publicGet: vi.fn(), ApiError: class extends Error {} }));

import { Support, overallOf } from "./modules";
import { DESCRIPTIONS } from "./Console";

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("formats relative times both ways", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  expect(relTime("2026-12-12T11:59:50Z", now)).toBe("just now");
  expect(relTime("2026-12-12T11:55:00Z", now)).toBe("5 min ago");
  expect(relTime("2026-12-12T15:00:00Z", now)).toBe("in 3 h");
  expect(relTime("2026-12-11T12:00:00Z", now)).toBe("1 day ago");
  expect(relTime("2026-12-02T12:00:00Z", now)).toBe("10 days ago");
  expect(relTime("nonsense", now)).toBe("—");
});

it("shows relative and absolute time with a machine-readable stamp", () => {
  render(<At iso="2026-01-02T03:04:05Z" />);
  const t = document.querySelector("time")!;
  expect(t.getAttribute("dateTime")).toBe("2026-01-02T03:04:05Z");
  expect(t.getAttribute("title")).toBeTruthy();
  expect(t.textContent).toContain(t.getAttribute("title")!);
});

it("gives every status word one tone", () => {
  expect(toneOf("ACTIVE")).toBe("green");
  expect(toneOf("past_due")).toBe("red");
  expect(toneOf("waiting on user")).toBe("amber");
  expect(toneOf("TRIALING")).toBe("blue");
  expect(toneOf("whatever")).toBe("");
  render(<Badge status="WAITING_ON_USER" />);
  const pill = screen.getByText("Waiting on user");
  expect(pill.className).toBe("pill amber");
  expect(fmt(277025)).toBe((277025).toLocaleString());
  expect(fmt(null)).toBe("–");
});

it("does not let a provider disabled by configuration degrade the overall status", () => {
  const svc = (service: string, status: string) => ({ service, status, latency_ms: 1, details: null });
  expect(
    overallOf({ overall_status: "DEGRADED", services: [svc("API", "OPERATIONAL"), svc("Old auth", "DISABLED")] }),
  ).toBe("OPERATIONAL");
  expect(overallOf({ overall_status: "DEGRADED", services: [svc("API", "DOWN"), svc("Old auth", "DISABLED")] })).toBe(
    "DEGRADED",
  );
});

it("describes every console screen in one line", () => {
  const keys = Object.keys(DESCRIPTIONS);
  expect(keys).toHaveLength(39); // + News feeds (1 Jan 2027)
  for (const k of keys) expect(DESCRIPTIONS[k].length).toBeGreaterThan(10);
});

it("filters a long ticket list locally without extra API calls", async () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    id: `t${i}`,
    subject: i === 3 ? "Invoice missing" : `Login issue ${i}`,
    category: "ACCOUNT",
    severity: "LOW",
    status: "OPEN",
    assignee_id: null,
    version: 1,
    overdue: false,
    requester_email: `u${i}@example.test`,
    sla_due_at: "2026-12-12T12:00:00Z",
    created_at: "2026-12-12T10:00:00Z",
  }));
  api.mockResolvedValue({ data: rows, total: rows.length });
  render(<Support writable meId="me" />);
  const box = await screen.findByRole("searchbox", { name: "Filter tickets by text" });
  const calls = api.mock.calls.length;
  fireEvent.change(box, { target: { value: "invoice" } });
  expect(screen.getByText("Invoice missing")).toBeTruthy();
  expect(screen.queryByText("Login issue 1")).toBeNull();
  expect(screen.getByText("1 of 12")).toBeTruthy();
  expect(api.mock.calls.length).toBe(calls);
});
