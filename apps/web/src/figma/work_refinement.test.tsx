import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1", role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({
  default: { post: vi.fn(async () => ({})), patch: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
const job = { id: "j1", title: "Contract design", job_type: "contract", company_name: "Acme", posted_at: "2026-11-23" };
const saved = { ...job, id: "older", title: "Older saved contract" };
const calls: { path: string | null; params?: Record<string, unknown> }[] = vi.hoisted(() => []);
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    useApi: (path: string | null, params?: Record<string, unknown>) => {
      calls.push({ path, params });
      const types = ([] as unknown[]).concat(params?.job_type ?? []);
      return {
        data:
          path === "/jobs"
            ? types.includes("contract")
              ? [job]
              : []
            : path === "/saved-jobs"
              ? [saved]
              : path === "/matching/recommendations" && params?.kind === "freelance"
                ? [
                    {
                      id: "m1",
                      status: "new",
                      overall_score: 71,
                      job,
                      matching_skills: ["Figma"],
                      missing_skills: ["Blender"],
                    },
                    { id: "m2", status: "new", overall_score: 90, job: saved },
                    {
                      id: "m3",
                      status: "dismissed",
                      overall_score: 99,
                      job: { ...job, id: "no", title: "Hidden one" },
                    },
                  ]
                : path === "/files"
                  ? [{ id: "doc", kind: "file", name: "Portfolio" }]
                  : undefined,
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    },
  };
});
import api from "@/lib/api";
import { Work } from "./FreelanceFind";
import { WorkTabs, AI_TAB } from "./rap_work";

describe("Work refinements", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.location.hash = "work";
  });
  it("shows saved contracts beyond the current search page", async () => {
    render(<Work />);
    await userEvent.click(screen.getByRole("tab", { name: "Saved (1)" }));
    expect(screen.getByRole("button", { name: "Older saved contract" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Contract design" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("tablist", { name: "Projects" })).getAllByRole("tab")).toHaveLength(4);
  });
  it("shows matched projects best first, says why they fit and hides one that does not", async () => {
    render(<Work matched />);
    expect(screen.getByRole("heading", { name: "Best matches", level: 1 })).toBeInTheDocument();
    const titles = within(screen.getByRole("list", { name: "Available projects" })).getAllByRole("heading", {
      level: 2,
    });
    expect(titles.map((t) => t.textContent)).toEqual(["Older saved contract", "Contract design"]);
    await userEvent.click(screen.getByRole("button", { name: "Contract design" }));
    expect(screen.getByRole("list", { name: "Skills you have" })).toHaveTextContent("Figma");
    expect(screen.getByRole("list", { name: "Skills you could add" })).toHaveTextContent("Blender");
    await userEvent.click(screen.getByRole("button", { name: "Not for me" }));
    expect(api.patch).toHaveBeenCalledWith("/matching/m1/status", { status: "dismissed" });
  });
  it("preserves the selected list tab when returning from AI matches", async () => {
    render(
      <WorkTabs
        items={["Best matches", "Most recent", "Saved", AI_TAB].map((key) => ({ key, label: key }))}
        v={AI_TAB}
      />,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Saved" }));
    expect(sessionStorage.getItem("rap-work-tab")).toBe("Saved");
    expect(window.location.hash).toBe("#work");
  });
});

describe("Work filters (same as Jobs, limited to contract and freelance)", () => {
  beforeEach(() => {
    calls.length = 0;
    window.location.hash = "work";
  });
  const lastJobs = () => [...calls].reverse().find((c) => c.path === "/jobs")?.params ?? {};
  it("always narrows the job type to contract and freelance work", () => {
    render(<Work />);
    expect(lastJobs().job_type).toEqual(["contract", "freelance"]);
  });
  it("searches by keyword and location together", async () => {
    render(<Work />);
    await userEvent.type(screen.getByLabelText("Search for projects"), "figma");
    await userEvent.type(screen.getByLabelText("Project location"), "Berlin");
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(lastJobs()).toMatchObject({ query: "figma", location: "Berlin", job_type: ["contract", "freelance"] });
  });
  it("offers the full filter panel", async () => {
    render(<Work />);
    await userEvent.click(screen.getByRole("button", { name: /all filters/i }));
    expect(screen.getByRole("dialog", { name: "Job filters" })).toBeInTheDocument();
    expect(screen.getByLabelText("Distance")).toBeInTheDocument();
    expect(screen.getByLabelText("Minimum yearly salary")).toBeInTheDocument();
  });
});

it("groups contract and freelance applications by status and invitation expiry", async () => {
  const { bucket } = await import("./WorkProposals");
  const classify = (status: string, invite_expires_at?: string) =>
    bucket({ job, application: { id: "a", status, invite_expires_at } });
  expect(classify("SUBMITTED")).toBe("Submitted proposals");
  expect(classify("REVIEWING")).toBe("Active proposals");
  expect(classify("INVITED")).toBe("Invitations");
  expect(classify("INVITED", "2000-01-01")).toBe("Archived");
  expect(classify("WITHDRAWN")).toBe("Archived");
  expect(bucket({ job: { ...job, job_type: "full-time" }, application: { id: "a", status: "SUBMITTED" } })).toBe("");
});

it("submits fixed terms, screening answers and selected files through applications", async () => {
  const { ProposalForm } = await import("./WorkProposals");
  const api = (await import("@/lib/api")).default;
  const sent = vi.fn();
  const user = userEvent.setup();
  render(
    <ProposalForm
      job={{ ...job, salary_period: "project", screening_questions: [{ id: "q", question: "When can you start?" }] }}
      rate={0}
      close={vi.fn()}
      sent={sent}
    />,
  );
  await user.type(screen.getByLabelText("Fixed price (USD)"), "250");
  await user.type(screen.getByLabelText("Estimated duration"), "Two weeks");
  await user.type(screen.getByLabelText("Cover letter"), "See portfolio");
  await user.type(screen.getByLabelText("When can you start?"), "Monday");
  await user.click(screen.getByLabelText("Portfolio"));
  await user.click(screen.getByRole("button", { name: "Send proposal" }));
  expect(api.post).toHaveBeenCalledWith("/applications/jobs/j1", {
    cover_note: "Fixed price: $250\n\nDuration: Two weeks\n\nSee portfolio",
    attachment_ids: ["doc"],
    answers: [{ question_id: "q", answer: "Monday" }],
  });
  expect(sent).toHaveBeenCalledOnce();
});

it("drafts the proposal and suggests terms, all editable and nothing sent", async () => {
  const { ProposalForm } = await import("./WorkProposals");
  const api = (await import("@/lib/api")).default;
  vi.mocked(api.post).mockImplementationOnce(async () => ({
    data: {
      text: "I would start with the data model.",
      prompt_version: "1",
      check: ["adds the number 10"],
      terms: { kind: "fixed", amount: 500, basis: "The middle of the client's budget ($400 to $600)." },
    },
  }));
  const sent = vi.fn();
  const user = userEvent.setup();
  render(<ProposalForm job={{ ...job }} rate={40} close={vi.fn()} sent={sent} />);
  await user.click(screen.getByRole("button", { name: "Draft with AI" }));
  expect(api.post).toHaveBeenLastCalledWith("/applications/jobs/j1/proposal-draft");
  expect(await screen.findByDisplayValue("I would start with the data model.")).toBeInTheDocument();
  expect(screen.getByLabelText("Fixed price (USD)")).toHaveValue(500);
  expect(screen.getByRole("status")).toHaveTextContent("Suggested terms: The middle of the client's budget");
  expect(screen.getByRole("status")).toHaveTextContent("Check before sending: the draft adds the number 10.");
  expect(sent).not.toHaveBeenCalled();
});
