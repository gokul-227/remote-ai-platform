import { describe, expect, it } from "vitest";
import { notificationGroup, notificationTarget } from "./notification_routes";

describe("notificationTarget", () => {
  it("opens the screen each API kind belongs to", () => {
    expect(notificationTarget("meeting").route).toBe("meetings");
    expect(notificationTarget("milestone_update").route).toBe("contracts");
    expect(notificationTarget("deliverable").route).toBe("contracts");
    expect(notificationTarget("escrow_funded").route).toBe("earnings");
    expect(notificationTarget("job_alert").route).toBe("jobs");
    expect(notificationTarget("organisation_invite").route).toBe("invitations");
    expect(notificationTarget("work_submission").route).toBe("submissions");
    expect(notificationTarget("work_review").route).toBe("submissions");
    expect(notificationTarget("task_offer_update").route).toBe("taskmarket/offers");
    expect(notificationTarget("connection_request").route).toBe("invitations");
    expect(notificationTarget("connection_update").route).toBe("network");
    expect(notificationTarget("application_update").route).toBe("applications");
    expect(notificationTarget("contract_offer").route).toBe("contracts");
    expect(notificationTarget("payment_released").route).toBe("earnings");
    expect(notificationTarget("message").action).toBe("Open chat");
  });

  it("falls back to the feed for unknown or missing kinds", () => {
    expect(notificationTarget("system")).toEqual({ route: "feed", icon: "bell", action: "" });
    expect(notificationTarget(undefined).route).toBe("feed");
  });
});

describe("notificationGroup", () => {
  const now = new Date(2026, 11, 12, 15, 0, 0);
  it("groups by local day and week", () => {
    expect(notificationGroup(new Date(2026, 11, 12, 1, 0).toISOString(), now)).toBe("Today");
    expect(notificationGroup(new Date(2026, 11, 9, 9, 0).toISOString(), now)).toBe("This week");
    expect(notificationGroup(new Date(2026, 10, 1).toISOString(), now)).toBe("Earlier");
    expect(notificationGroup(null, now)).toBe("Earlier");
    expect(notificationGroup("not a date", now)).toBe("Earlier");
  });
});
