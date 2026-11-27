import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(), post: vi.fn(() => Promise.resolve({ data: {} })) },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
import api from "@/lib/api";
import { jobDescription } from "./rap_jobs";
import { FeedbackModal, cardSnippet, useFeedbackTargets } from "./rap_work";
import { splitRunInHeadings } from "./live";

describe("run-in headings", () => {
  it("puts headings on their own line when they run into the text", () => {
    expect(splitRunInHeadings("About Future Group Future Group is a fund.", "Future Group")).toBe(
      "About Future Group\nFuture Group is a fund.",
    );
    expect(splitRunInHeadings("We build tools. Requirements You know SQL.")).toBe(
      "We build tools.\n\nRequirements\nYou know SQL.",
    );
  });
  it("leaves ordinary prose alone", () => {
    expect(splitRunInHeadings("Benefits include remote work.")).toBe("Benefits include remote work.");
    expect(splitRunInHeadings("We talk about us a lot.")).toBe("We talk about us a lot.");
  });
  it("starts the card preview with prose, not the heading", () => {
    expect(cardSnippet("About Future Group Future Group is a fund. Join us.", "Future Group")).toBe(
      "Future Group is a fund. Join us.",
    );
  });
  it("cleans the detail description too", () => {
    expect(jobDescription("About the role You will lead.", "Lead", "Acme")).toBe("About the role\nYou will lead.");
  });
});

describe("jobDescription", () => {
  it("drops a first line that repeats the title and keeps line breaks", () => {
    expect(jobDescription("Data Analyst\n\nWe are hiring.\n• SQL\n* Python", "Data analyst")).toBe(
      "We are hiring.\n- SQL\n- Python",
    );
  });
  it("is empty when the description is only the title", () => {
    expect(jobDescription("  Data Analyst ", "Data Analyst")).toBe("");
    expect(jobDescription(null, "x")).toBe("");
  });
});

describe("FeedbackModal", () => {
  it("needs a rating and text, then posts to the project reviews endpoint", async () => {
    const onSent = vi.fn();
    render(
      <FeedbackModal
        target={{ key: "c1", projectId: "p1", revieweeId: "u2", name: "Ana", title: "Site rebuild" }}
        onClose={() => {}}
        onSent={onSent}
      />,
    );
    const submit = screen.getByRole("button", { name: "Submit feedback" });
    expect(submit).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: "4 stars" }));
    await userEvent.type(screen.getByRole("textbox"), "Clear communication");
    expect(submit).toBeEnabled();
    await userEvent.click(submit);
    expect(api.post).toHaveBeenCalledWith("/projects/p1/reviews", {
      reviewee_id: "u2",
      rating: 4,
      comment: "Clear communication",
    });
    expect(onSent).toHaveBeenCalledWith("Feedback sent to Ana");
  });
});

describe("completed project feedback eligibility", () => {
  beforeEach(() => vi.clearAllMocks());
  function backend({ status = "COMPLETED", member = true, reviewed = false, denied = false } = {}) {
    vi.mocked(api.get).mockImplementation(async (url) => {
      if (url === "/contracts/me") return { data: [] };
      if (url === "/projects") return { data: [{ id: "p1", status }] };
      if (url === "/projects/p1") {
        if (denied) throw new Error("403");
        return {
          data: {
            project: { status, company_id: "co", title: "Site rebuild" },
            member_ids: member ? ["u1", "u2"] : ["u2"],
            people: { u2: { full_name: "Ana" } },
          },
        };
      }
      if (url === "/projects/p1/reviews") return { data: reviewed ? [{ reviewer_id: "u1", reviewee_id: "u2" }] : [] };
      if (url === "/companies/co") return { data: { user_id: "owner", name: "Client" } };
      throw new Error(`Unexpected ${url}`);
    });
  }
  it("offers real participants without a contract, removes sent feedback, and clears on signout", async () => {
    backend();
    const { result, rerender } = renderHook(({ id }) => useFeedbackTargets(id), {
      initialProps: { id: "u1" as string | undefined },
    });
    await waitFor(() => expect(result.current.targets).toHaveLength(2));
    expect(result.current.targets.map((t) => t.revieweeId)).toEqual(["u2", "owner"]);
    act(() => result.current.markSent("p1:u2"));
    expect(result.current.targets.map((t) => t.revieweeId)).toEqual(["owner"]);
    rerender({ id: undefined });
    expect(result.current.targets).toEqual([]);
  });
  it.each([{ status: "ACTIVE" }, { member: false }, { denied: true }])("fails closed for %j", async (options) => {
    backend(options);
    const { result } = renderHook(() => useFeedbackTargets("u1"));
    await act(async () => {});
    expect(result.current.targets).toEqual([]);
  });
  it("excludes feedback already persisted by the backend", async () => {
    backend({ reviewed: true });
    const { result } = renderHook(() => useFeedbackTargets("u1"));
    await waitFor(() => expect(result.current.targets).toHaveLength(1));
    expect(result.current.targets[0].revieweeId).toBe("owner");
  });
});

it("keeps feedback open on an API error with one selected star option", async () => {
  vi.mocked(api.post).mockRejectedValueOnce(new Error("403"));
  const onSent = vi.fn();
  render(
    <FeedbackModal
      target={{ key: "c", projectId: "p", revieweeId: "u", name: "Ana", title: "Build" }}
      onClose={() => {}}
      onSent={onSent}
    />,
  );
  await userEvent.click(screen.getByRole("radio", { name: "4 stars" }));
  expect(screen.getAllByRole("radio", { checked: true })).toHaveLength(1);
  await userEvent.type(screen.getByRole("textbox"), "Good work");
  await userEvent.click(screen.getByRole("button", { name: "Submit feedback" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't send your feedback.");
  expect(onSent).not.toHaveBeenCalled();
});
