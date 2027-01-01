import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", has_professional_profile: true } }) }));
vi.mock("./FeedCards", () => ({
  PeopleRail: () => <section aria-label="People rail" />,
  JobsRail: () => <section aria-label="Jobs rail" />,
  EventsRail: () => <section aria-label="Events rail" />,
}));
vi.mock("./live", () => ({ goRoute: vi.fn(), useApi: () => ({ data: { profile_score: 40 } }) }));
import { SectionRail } from "./SectionRail";

const labels = (route: string) =>
  Array.from(render(<SectionRail route={route} />).container.querySelectorAll("section")).map((s) => s.getAttribute("aria-label"));

it("keeps job-seeker cards off the hiring screens", () => {
  for (const route of ["candidates", "cojobs", "codash", "postjob", "ride"]) {
    const l = labels(route);
    expect(l).toContain("People rail");
    expect(l).not.toContain("Profile strength");
    expect(l).not.toContain("Your job alerts");
  }
});

it("still shows profile strength to job seekers", () => {
  expect(labels("saved")).toContain("Profile strength");
});
