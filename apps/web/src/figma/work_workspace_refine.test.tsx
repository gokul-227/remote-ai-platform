import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1", role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(async () => ({ data: [] })), post: vi.fn(), patch: vi.fn() },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
const state = vi.hoisted(() => ({
  fail: "" as string,
  reload: () => {},
  contracts: null as unknown[] | null,
  data: {} as Record<string, unknown>,
}));
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    useApi: (path: string | null) => ({
      data:
        path && path === state.fail
          ? undefined
          : path && path in state.data
            ? state.data[path]
            : path === "/contracts/me" && state.contracts
              ? state.contracts
              : path?.startsWith("/projects/reputation")
                ? { reviews: [] }
                : [],
      loading: false,
      error: path && path === state.fail ? new Error("x") : null,
      reload: state.reload,
    }),
  };
});
import { Contracts } from "./ContractPages";
import api from "@/lib/api";
import { Deliveries, Proposals, Reviews } from "./FreelanceWork";
import { SectionTabs } from "./rap_workkit";

const task = (id: string, title: string, more = {}) => ({ id, title, status: "IN_PROGRESS", ...more });
const person = { id: "w", full_name: "Kim Worker" };

describe("Proposals and offers", () => {
  const freelance = (id: string, title: string, status: string) => ({
    job: { id: `job-${id}`, title, job_type: "freelance", company_name: "Acme" },
    application: { id, status, cover_note: "Fixed price: $250" },
  });
  beforeEach(() => {
    state.fail = "";
    state.data = {
      "/applications/me": [
        freelance("a1", "Logo", "INVITED"),
        freelance("a2", "App", "SHORTLISTED"),
        freelance("a3", "Old", "REJECTED"),
      ],
      "/projects/my-offers": [
        {
          offer: { id: "o1", status: "OFFERED", match_score: 90 },
          task: task("t1", "Build API"),
          project_title: "Shop",
        },
      ],
      "/projects/client-work": {
        offers: [
          {
            offer: { id: "o2", status: "OFFERED", match_score: 80 },
            task: task("t2", "Write copy"),
            project_title: "Shop",
            person,
          },
        ],
        submissions: [],
      },
    };
  });
  it("opens with what waits for an answer: invitations and task offers together", async () => {
    render(<Proposals />);
    expect(screen.getByRole("button", { name: "For you 2" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Accept invitation: Logo" }));
    expect(api.patch).toHaveBeenLastCalledWith("/applications/a1/respond", { accept: true });
    await userEvent.click(screen.getByRole("button", { name: "Decline offer: Build API" }));
    expect(api.patch).toHaveBeenLastCalledWith("/projects/task-offers/o1", { status: "DECLINED" });
  });
  it("shows how far a proposal got", async () => {
    render(<Proposals />);
    await userEvent.click(screen.getByRole("button", { name: "Your proposals 1" }));
    const path = screen.getByRole("list", { name: "Your proposal" });
    expect(within(path).getByText("Shortlisted")).toHaveAttribute("aria-current", "step");
  });
  it("lists offers this member sent, with the person, and can cancel them", async () => {
    render(<Proposals />);
    await userEvent.click(screen.getByRole("button", { name: "Offers you sent 1" }));
    expect(screen.getByText("Kim Worker · Shop")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel offer: Write copy" }));
    expect(api.patch).toHaveBeenLastCalledWith("/projects/task-offers/o2/cancel");
  });
  it("shows an error with retry instead of an empty state", async () => {
    state.fail = "/projects/my-offers";
    state.reload = vi.fn();
    render(<Proposals />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your offers.");
    expect(screen.queryByText("No offers waiting")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.reload).toHaveBeenCalled();
  });
});

describe("Deliveries", () => {
  beforeEach(() => {
    state.fail = "";
    vi.mocked(api.patch).mockReset();
    vi.mocked(api.post).mockReset();
    state.data = {
      "/projects/my-tasks": [
        {
          task: task("t1", "Booking page"),
          project_title: "Shop",
          latest_submission: {
            id: "s1",
            status: "CHANGES_REQUESTED",
            version: 1,
            summary: "v1",
            review_note: "Bigger buttons",
          },
        },
      ],
      "/projects/client-work": {
        offers: [],
        submissions: [
          {
            submission: {
              id: "s2",
              status: "SUBMITTED",
              version: 2,
              summary: "Copy is ready",
              artifact_urls: ["https://example.com/copy", "javascript:alert(1)"],
            },
            task: task("t2", "Write copy"),
            project_title: "Shop",
            person,
          },
        ],
      },
    };
  });
  it("lets a client approve work that was handed in", async () => {
    render(<Deliveries />);
    expect(screen.getByText("Copy is ready")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Approve: Write copy" }));
    expect(api.patch).toHaveBeenCalledWith("/projects/submissions/s2/review", {
      status: "APPROVED",
      review_note: null,
    });
  });
  it("sends work back only with a reason", async () => {
    render(<Deliveries />);
    await userEvent.click(screen.getByRole("button", { name: "Ask for changes: Write copy" }));
    expect(screen.getByRole("button", { name: "Send back" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("What should change?"), "Shorter please");
    await userEvent.click(screen.getByRole("button", { name: "Send back" }));
    expect(api.patch).toHaveBeenCalledWith("/projects/submissions/s2/review", {
      status: "CHANGES_REQUESTED",
      review_note: "Shorter please",
    });
  });
  it("shows the requested change and keeps the text when handing in fails", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new Error("x"));
    render(<Deliveries />);
    expect(screen.getByText("Bigger buttons")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Hand in work for Booking page" }));
    await userEvent.type(screen.getByLabelText("What is finished?"), "Done now");
    await userEvent.click(screen.getByRole("button", { name: "Hand in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your text is still here");
    expect(screen.getByLabelText("What is finished?")).toHaveValue("Done now");
  });
});

it("shows the rating and each review", () => {
  state.data = {
    "/projects/reputation/u1": {
      average_rating: 4.5,
      completion_rate: 100,
      rating_count: 2,
      reviews: [{ id: "r", rating: 5, comment: "Great", created_at: "2026-12-01" }],
    },
  };
  render(<Reviews />);
  expect(screen.getByText("4.5")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "5 of 5 stars" })).toBeInTheDocument();
  expect(screen.getByText("Great")).toBeInTheDocument();
});

describe("Contracts", () => {
  it("shows an error state with retry when contracts fail", () => {
    state.fail = "/contracts/me";
    render(<Contracts />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your contracts.");
  });
  it("shows an offer that waits for a signature with its next step", () => {
    state.fail = "";
    state.contracts = [
      {
        id: "c1",
        title: "Illustration commission",
        status: "OFFERED",
        rate_type: "FIXED",
        rate_amount: 400,
        currency: "USD",
        milestones: [],
        client_id: "c",
        worker_id: "u1",
        client: { full_name: "Dana Client" },
        worker: { full_name: "Riley" },
      },
    ];
    render(<Contracts />);
    expect(screen.getByRole("button", { name: /Illustration commission\. Read and sign/ })).toBeInTheDocument();
    state.contracts = null;
  });
});

describe("SectionTabs", () => {
  it("moves selection with arrow keys", async () => {
    const set = vi.fn();
    render(
      <SectionTabs
        label="T"
        v="a"
        set={set}
        items={[
          ["a", "A"],
          ["b", "B"],
        ]}
      />,
    );
    screen.getByRole("tab", { name: "A" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(set).toHaveBeenCalledWith("b");
    await userEvent.keyboard("{End}");
    expect(set).toHaveBeenLastCalledWith("b");
  });
});
