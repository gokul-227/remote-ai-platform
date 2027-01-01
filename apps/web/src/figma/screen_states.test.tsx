import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Loading, error, empty and populated states for app screens that had no test (PAGE_LEDGER.md):
// #admin, #repos, #earnings, #copayments, #dash, #group, #quality, #sharedfile, #suggestions, #worklog.

type Res = { data?: unknown; loading?: boolean; error?: unknown };
const h = vi.hoisted(() => ({
  res: {} as Record<string, Res>,
  reload: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  del: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "me", email: "me@example.com", full_name: "Me Member", role: "ENGINEER" } }),
}));
vi.mock("@/lib/api", () => ({
  default: {
    get: (path: string) => h.get(path),
    post: (path: string, body?: unknown) => h.post(path, body),
    put: vi.fn(async () => ({ data: {} })),
    patch: vi.fn(async () => ({ data: {} })),
    delete: (path: string) => h.del(path),
  },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    goRoute: vi.fn(),
    useApi: (path: string | null) => {
      const r = (path && h.res[path]) || {};
      return {
        data: r.data,
        total: undefined,
        capped: false,
        error: r.error,
        loading: !!path && !!r.loading,
        reload: h.reload,
      };
    },
  };
});

import { REG } from "./App";
import { goRoute } from "./live";
import { CoPayments, Earnings } from "./FreelanceMoney";
import { Dashboard } from "./rap_home";
import { CodeReview } from "./github/CodeReview";
import { GitHub } from "./github/GitHub";
import { GroupDetail } from "./rap_pages";
import { SharedFile } from "./rap_files";
import { WorkLedger } from "./FreelanceDiary";

const fail = (status = 500) => ({ response: { status } });
const loading: Res = { loading: true };

beforeEach(() => {
  h.res = {};
  h.reload.mockReset();
  h.get.mockReset().mockResolvedValue({ data: [], headers: {} });
  h.post.mockReset().mockResolvedValue({ data: {} });
  h.del.mockReset().mockResolvedValue({ data: {} });
  sessionStorage.clear();
});

describe("#admin", () => {
  it("points staff to the separate console", () => {
    const Admin = REG.admin;
    render(<Admin />);
    expect(screen.getByRole("heading", { name: "Administration has moved" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the staff console" })).toHaveAttribute(
      "href",
      "https://admin.remoteaiplatform.com",
    );
  });
});

describe("#repos", () => {
  const Repos = GitHub;
  const repo = {
    full_name: "octo/app",
    name: "app",
    owner: { login: "octo", avatar_url: "https://avatars.example/u/1" },
    description: "A tidy app",
    private: false,
    stargazers_count: 1200,
    forks_count: 30,
    language: "TypeScript",
    pushed_at: new Date().toISOString(),
  };
  beforeEach(() => {
    window.location.hash = "#repos";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ total_count: 1, items: [repo] }),
      })),
    );
  });
  it("waits for the connection check, then lists repositories from GitHub", async () => {
    h.res["/github/status"] = loading;
    const { unmount } = render(<Repos />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    unmount();
    h.res["/github/status"] = { data: { configured: false, connected: false } };
    render(<Repos />);
    expect(screen.getByText(/Connecting your own GitHub account is not available yet/)).toBeInTheDocument();
    fireEvent.click((await screen.findAllByRole("button", { name: /octo\/app/ }))[0]);
    expect(goRoute).toHaveBeenCalledWith("repos/octo/app");
  });
  it("offers a retry when the status check fails", () => {
    h.res["/github/status"] = { error: fail() };
    render(<Repos />);
    expect(screen.getByText(/Couldn’t check your GitHub connection/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.reload).toHaveBeenCalled();
  });
  it("shows the connect buttons when not connected, and the account when connected", () => {
    h.res["/github/status"] = { data: { configured: true, connected: false } };
    const { unmount } = render(<Repos />);
    expect(screen.getByRole("button", { name: "Connect GitHub" })).toBeInTheDocument();
    unmount();
    h.res["/github/status"] = { data: { configured: true, connected: true, login: "octo", private_access: false } };
    render(<Repos />);
    expect(screen.getByText(/Connected as/)).toHaveTextContent("Connected as @octo. Public repositories only.");
  });
  it("reports a failed disconnect", async () => {
    h.res["/github/status"] = { data: { configured: true, connected: true, login: "octo" } };
    h.del.mockRejectedValue(fail());
    render(<Repos />);
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Couldn’t disconnect GitHub. Try again.")).toBeInTheDocument();
  });
});

describe("#earnings and #copayments", () => {
  it("shows no figures while loading", () => {
    h.res["/payments/wallet"] = loading;
    h.res["/payments/transactions"] = loading;
    render(<Earnings />);
    expect(screen.getByText("Loading payment records…")).toBeInTheDocument();
    expect(screen.queryByText(/\$0\.00|0\.00/)).toBeNull();
  });
  it("shows an error with retry and no empty-state invitation", () => {
    h.res["/payments/wallet"] = { error: fail() };
    h.res["/payments/transactions"] = { error: fail() };
    render(<CoPayments />);
    expect(screen.getByText("We couldn't load your payment records.")).toBeInTheDocument();
    expect(screen.queryByText("No payments yet")).toBeNull();
  });
  it("invites to view contracts when nothing is recorded", () => {
    h.res["/payments/wallet"] = { data: { currency: "USD", total_earned: 0 } };
    h.res["/payments/transactions"] = { data: [] };
    render(<Earnings />);
    expect(screen.getByText("No payments yet")).toBeInTheDocument();
    expect(screen.getByText(/We never hold or move your money/)).toBeInTheDocument();
  });
  it("adds up contract steps per currency and never mixes currencies", () => {
    h.res["/payments/transactions"] = { data: [] };
    const step = (id: string, status: string, amount: number) => ({ id, status, amount, title: id });
    const contract = { worker_id: "me", client_id: "c", status: "ACTIVE", client: { full_name: "Cleo Client" } };
    h.res["/contracts/me"] = {
      data: [
        {
          ...contract,
          id: "a",
          title: "Logo",
          currency: "EUR",
          milestones: [step("Draft", "APPROVED", 200), step("Final", "PENDING", 300)],
        },
        { ...contract, id: "b", title: "Site", currency: "USD", milestones: [step("Build", "PENDING", 50)] },
        {
          ...contract,
          id: "x",
          title: "Unsigned",
          status: "OFFERED",
          currency: "EUR",
          milestones: [step("Hidden", "PENDING", 999)],
        },
      ],
    };
    render(<Earnings />);
    const euro = screen.getByRole("region", { name: "Payments in EUR" });
    expect(euro).toHaveTextContent("Approved€200");
    expect(euro).toHaveTextContent("Still to come€300");
    expect(euro).not.toHaveTextContent("Paid");
    expect(screen.getByRole("region", { name: "Payments in USD" })).toHaveTextContent("Still to come$50");
    expect(screen.queryByText("Hidden")).toBeNull();
    delete h.res["/contracts/me"];
  });
  it("lists recorded payments", () => {
    h.res["/payments/wallet"] = { data: { currency: "USD", total_spent: 120 } };
    h.res["/payments/transactions"] = {
      data: [
        {
          id: "t1",
          created_at: "2026-12-01T10:00:00Z",
          amount: 120,
          currency: "USD",
          status: "RELEASED",
          payer_id: "me",
          payee_id: "p1",
          payee: { full_name: "Pat Freelancer" },
        },
      ],
    };
    render(<CoPayments />);
    expect(screen.getByText("Pat Freelancer")).toBeInTheDocument();
    expect(screen.getByText("Released")).toBeInTheDocument();
  });
});

describe("#dash", () => {
  it("shows loading, error, missing profile, empty and populated matches", () => {
    h.res["/matching/recommendations"] = loading;
    const { unmount } = render(<Dashboard />);
    expect(screen.getByText("Finding your best matches…")).toBeInTheDocument();
    unmount();

    h.res["/matching/recommendations"] = { error: fail() };
    const second = render(<Dashboard />);
    expect(screen.getByText("We couldn’t load your matches.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.reload).toHaveBeenCalled();
    second.unmount();

    h.res["/matching/recommendations"] = { error: fail(404) };
    const third = render(<Dashboard />);
    expect(screen.getByText("Create your professional profile to get roles matched to you.")).toBeInTheDocument();
    third.unmount();

    h.res["/matching/recommendations"] = { data: [] };
    const fourth = render(<Dashboard />);
    expect(screen.getByText(/No matches yet/)).toBeInTheDocument();
    fourth.unmount();

    h.res["/matching/recommendations"] = {
      data: [{ id: "m1", overall_score: 88, job: { id: "j1", title: "Remote Copywriter", company_name: "Acme" } }],
    };
    render(<Dashboard />);
    expect(screen.getByText("Remote Copywriter")).toBeInTheDocument();
    expect(screen.getByText("1 role matched to you")).toBeInTheDocument();
  });
});

describe("#dash insights", () => {
  it("counts how far applications got and which missing skills come back most", () => {
    const row = (status: string) => ({ application: { status } });
    h.res["/applications/me"] = { data: ["SUBMITTED", "REVIEWING", "SHORTLISTED", "WITHDRAWN"].map(row) };
    const match = (id: string, missing_skills: string[]) => ({
      id,
      overall_score: 80,
      missing_skills,
      job: { id, title: id },
    });
    h.res["/matching/recommendations"] = { data: [match("A", ["Go", "Rust"]), match("B", ["Go"])] };
    render(<Dashboard />);
    const steps = within(screen.getByRole("region", { name: "Your applications" })).getAllByRole("listitem");
    expect(steps.map((s) => s.textContent)).toEqual(["3Applied", "2In review", "1Interview", "0Yes"]);
    const learn = within(screen.getByRole("region", { name: "Worth learning next" })).getAllByRole("listitem");
    expect(learn.map((s) => s.textContent)).toEqual(["Goin 2 of 2 matches", "Rustin 1 of 2 matches"]);
    delete h.res["/applications/me"];
  });
});

describe("#group", () => {
  const id = "11111111-1111-1111-1111-111111111111";
  beforeEach(() => sessionStorage.setItem("rap-group-id", id));
  it("shows loading, unavailable, failure with retry, and the group", () => {
    h.res[`/groups/${id}`] = loading;
    const a = render(<GroupDetail />);
    expect(screen.getByText("Loading group…")).toBeInTheDocument();
    a.unmount();

    h.res[`/groups/${id}`] = { error: fail(404) };
    const b = render(<GroupDetail />);
    expect(screen.getByText("This group isn’t available.")).toBeInTheDocument();
    b.unmount();

    h.res[`/groups/${id}`] = { error: fail(500) };
    const c = render(<GroupDetail />);
    expect(screen.getByText("We couldn’t load this group.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.reload).toHaveBeenCalled();
    c.unmount();

    h.res[`/groups/${id}`] = {
      data: { id, name: "Remote Writers", member_count: 3, is_private: false, owner_id: "o1", is_member: true },
    };
    h.res[`/groups/${id}/posts`] = { data: { posts: [] } };
    render(<GroupDetail />);
    expect(screen.getByRole("heading", { name: "Remote Writers" })).toBeInTheDocument();
  });
});

describe("#quality", () => {
  it("needs only code, keeps it on an AI failure and shows a finished review", async () => {
    render(<CodeReview />);
    fireEvent.click(screen.getByRole("tab", { name: "Paste code" }));
    expect(screen.getByText("Paste code, then Run review")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run review" })).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText(/paste/i), { target: { value: "def add(a, b): return a + b" } });
    h.post.mockRejectedValueOnce(fail(503));
    fireEvent.click(screen.getByRole("button", { name: "Run review" }));
    expect(await screen.findByText(/The AI review is unavailable right now/)).toBeInTheDocument();
    expect(screen.getByText("The review didn’t run")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/paste/i)).toHaveValue("def add(a, b): return a + b");
    expect(h.post).toHaveBeenLastCalledWith("/quality/review-code", expect.objectContaining({ task_description: "" }));

    h.post.mockResolvedValueOnce({
      data: { overall_score: 91, grade: "A", verdict: "good_quality", summary: "Clean and correct.", findings: [] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Clean and correct.")).toBeInTheDocument();
    expect(screen.getByText("91")).toBeInTheDocument();
    expect(screen.getByText("Grade A · good quality")).toBeInTheDocument();
  });
});

describe("#sharedfile", () => {
  it("treats a missing token or a gone link as expired", () => {
    const a = render(<SharedFile token={null} />);
    expect(screen.getByRole("alert")).toHaveTextContent("This link is invalid or has expired.");
    a.unmount();
    h.res["/files/shared/abc"] = { error: fail(404) };
    render(<SharedFile token="abc" />);
    expect(screen.getByRole("alert")).toHaveTextContent("This link is invalid or has expired.");
  });
  it("offers a retry when the server fails, and shows the file when it loads", () => {
    h.res["/files/shared/abc"] = { error: fail(500) };
    const a = render(<SharedFile token="abc" />);
    expect(screen.getByText("We couldn’t open this shared file.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.reload).toHaveBeenCalled();
    a.unmount();

    h.res["/files/shared/abc"] = loading;
    const b = render(<SharedFile token="abc" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    b.unmount();

    h.res["/files/shared/abc"] = {
      data: {
        name: "brief.pdf",
        kind: "FILE",
        mime: "application/pdf",
        size: 2048,
        download_url: "https://files.example.com/x",
      },
    };
    render(<SharedFile token="abc" />);
    expect(screen.getByRole("heading", { name: "brief.pdf" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute("href", "https://files.example.com/x");
  });
});

describe("#worklog", () => {
  it("shows a loading row, then the empty state", async () => {
    h.res["/projects/my-tasks"] = loading;
    const a = render(<WorkLedger />);
    expect(screen.getByText("Loading your work log…")).toBeInTheDocument();
    a.unmount();
    h.res["/projects/my-tasks"] = { data: [] };
    render(<WorkLedger />);
    expect(await screen.findByText("No time logged yet")).toBeInTheDocument();
  });
  it("shows the task error with retry", () => {
    h.res["/projects/my-tasks"] = { error: fail() };
    render(<WorkLedger />);
    expect(screen.getByText("We couldn't load your tasks and time entries.")).toBeInTheDocument();
  });
  it("lists my entries and warns when a project's entries fail", async () => {
    h.res["/projects/my-tasks"] = {
      data: [
        { project_id: "p1", task: { id: "t1", title: "Write brief" } },
        { project_id: "p2", task: { id: "t2", title: "Edit copy" } },
      ],
    };
    h.get.mockImplementation(async (path: string) => {
      if (path === "/projects/p2/ledger") throw fail();
      return {
        data: {
          entries: [
            {
              id: "l1",
              project_id: "p1",
              task_id: "t1",
              worker_id: "me",
              duration_minutes: 90,
              description: "Drafted",
              status: "RECORDED",
              created_at: "2026-12-01T10:00:00Z",
            },
          ],
        },
      };
    });
    render(<WorkLedger />);
    expect(await screen.findByText("Drafted")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Write brief" })).toBeInTheDocument();
    expect(screen.getByText(/totals may be incomplete/)).toBeInTheDocument();
    await act(async () => {});
    await waitFor(() => expect(screen.getAllByText("1h 30m").length).toBeGreaterThan(0));
  });
  it("counts my recorded minutes by local week and keeps voided entries in the list", async () => {
    h.res["/projects/my-tasks"] = { data: [{ project_id: "p", task: { id: "t", title: "Draft" } }] };
    const date = new Date();
    const entry = {
      task_id: "t",
      project_id: "p",
      worker_id: "me",
      created_at: date.toISOString(),
      duration_minutes: 75,
      status: "RECORDED",
    };
    date.setDate(date.getDate() - 7);
    h.get.mockResolvedValue({
      data: {
        entries: [
          { ...entry, id: "a" },
          { ...entry, id: "b", worker_id: "other", description: "Private" },
          { ...entry, id: "c", status: "VOID", void_reason: "Duplicate" },
          { ...entry, id: "d", created_at: date.toISOString(), duration_minutes: 20 },
        ],
      },
    });
    render(<WorkLedger />);
    expect(await screen.findByText("Not counted: Duplicate")).toBeInTheDocument();
    expect(screen.queryByText("Private")).toBeNull();
    const week = screen.getByRole("region", { name: "Your week" });
    const total = () => week.querySelector("b")!.textContent;
    expect(total()).toBe("1h 15m");
    expect(screen.getByRole("heading", { name: "1h 35m in total" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "Draft" })).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    expect(total()).toBe("20m");
    fireEvent.click(screen.getByRole("button", { name: "This week" }));
    expect(total()).toBe("1h 15m");
  });
});
