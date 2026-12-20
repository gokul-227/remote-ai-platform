import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { InviteBanner, InviteLink, PeopleYouMayKnow } from "./NetworkColdStart";
import { PeopleRail } from "./FeedCards";
import { FollowButton } from "./CompanyFollow";
import { CompanyPosts } from "./CompanyPosts";
import { Groups, Messenger, Notifications } from "./rap_social";
import { ProfileHistory } from "./ProfileHistory";
import { Saved } from "./rap_home";
import { Events } from "./rap_events";
import { UpgradeSheetView } from "./rap_upgrade";
import { SalaryTool, TextTool } from "../app/tools/Tools";
import { LaunchPlans } from "../app/pricing/LaunchPlans";
import { Join } from "../app/join/Join";

const { get, post, patch, put, del, auth } = vi.hoisted(() => ({
  get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), del: vi.fn(),
  auth: { user: { id: "me", full_name: "Member" }, loading: false },
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("@/lib/api", () => ({
  default: { get, post, patch, put, delete: del },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("./rap_billing_extras", () => ({ MessageCreditNote: () => null, CompanyBranding: () => null }));

beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue({ data: [] });
  auth.loading = false;
  window.history.replaceState(null, "", "/");
  localStorage.clear();
});

it("uses member actions on career tools, plans and join after auth resolves", () => {
  auth.loading = true;
  const view = render(<Join />);
  expect(screen.getByRole("status")).toHaveTextContent("Checking");
  expect(screen.queryByRole("link")).toBeNull();
  auth.loading = false;
  view.rerender(<><Join /><SalaryTool groups={{}} /><TextTool resume /><LaunchPlans /></>);
  expect(screen.getByText("Open my network")).toHaveAttribute("href", "/#network");
  expect(screen.getByText("Set up job alerts")).toHaveAttribute("href", "/#jobs");
  expect(screen.getByText(/Import this resume/)).toHaveAttribute("href", "/#onboarding/resume");
  expect(screen.getByText("View my plan")).toHaveAttribute("href", "/#billing");
});

it("recovers from a transient invite failure and clears accepted links from history", async () => {
  window.history.replaceState(null, "", "/#network?invite=abc&keep=1");
  get.mockRejectedValueOnce(new Error()).mockResolvedValue({ data: { inviter: { full_name: "Ada" } } });
  post.mockResolvedValue({ data: { created: false, status: "ACCEPTED" } });
  const notice = vi.fn();
  render(<InviteBanner onNotice={notice} />);
  expect(screen.getByRole("status")).toHaveTextContent("Checking");
  fireEvent.click(await screen.findByText("Retry"));
  fireEvent.click(await screen.findByText("Send connection request"));
  await waitFor(() => expect(notice).toHaveBeenCalledWith("You’re already connected with Ada."));
  expect(location.hash).toBe("#network?keep=1");
  expect(localStorage.getItem("rap-invite-token")).toBeNull();
});

it("prevents duplicate invite creation", () => {
  post.mockReturnValue(new Promise(() => {}));
  render(<InviteLink onNotice={vi.fn()} />);
  const button = screen.getByText("Create invite link");
  fireEvent.click(button);
  fireEvent.click(button);
  expect(button).toBeDisabled();
  expect(post).toHaveBeenCalledOnce();
});

it("shows a retry on suggestion errors and links unprofiled members by user ID", async () => {
  get.mockRejectedValueOnce(new Error()).mockResolvedValue({ data: [{ id: "p", full_name: "Ada", reasons: [] }] });
  render(<PeopleYouMayKnow onNotice={vi.fn()} />);
  fireEvent.click(await screen.findByText("Retry"));
  fireEvent.click(await screen.findByText("Ada"));
  expect(location.hash).toBe("#member/p");
});

it("reports rail connection errors and disables a successful request", async () => {
  get.mockResolvedValue({ data: [{ id: "p", full_name: "Ada", reasons: [] }] });
  post.mockRejectedValueOnce(new Error()).mockResolvedValue({});
  render(<PeopleRail />);
  fireEvent.click(await screen.findByText("Connect"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t send");
  fireEvent.click(screen.getByText("Connect"));
  expect(await screen.findByText("Sent")).toBeDisabled();
});

it("waits for the company follow state and offers a retry", async () => {
  get.mockRejectedValueOnce(new Error()).mockResolvedValue({ data: { following: true } });
  render(<FollowButton companyId="org" />);
  expect(screen.getByRole("button")).toBeDisabled();
  fireEvent.click(await screen.findByText("Retry"));
  expect(await screen.findByText("Following")).toBeEnabled();
});

it("retries company posts without claiming an empty page on failure", async () => {
  get.mockRejectedValueOnce(new Error()).mockResolvedValue({ data: { posts: [] } });
  render(<CompanyPosts company={{ id: "org" }} />);
  fireEvent.click(await screen.findByText("Retry"));
  expect(await screen.findByText("No posts yet")).toBeVisible();
});

it("keeps an unread notification on failure and queries older unread pages", async () => {
  get.mockResolvedValue({ data: [{ id: "n", kind: "message", title: "Hello", is_read: false }], headers: { "x-total-count": "51" } });
  patch.mockRejectedValue(new Error());
  render(<Notifications />);
  fireEvent.click(await screen.findByText("Hello"));
  expect(await screen.findByText("open anyway")).toBeVisible();
  expect(screen.getByText("Unread:")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Unread" }));
  fireEvent.click(await screen.findByText("Older notifications"));
  await screen.findByText("Newer notifications");
  expect(get).toHaveBeenLastCalledWith("/notifications", { params: { skip: 50, limit: 50, unread_only: true } });
});

it("keeps chat drafts separate even when switching back", async () => {
  get.mockImplementation(async (path) => ({ data: path === "/conversations" ?
    ["Ada", "Grace"].map((full_name) => ({ id: full_name, other_participant: { full_name } })) : [] }));
  render(<Messenger />);
  fireEvent.change(await screen.findByLabelText("Message"), { target: { value: "Only for Ada" } });
  fireEvent.click(screen.getByRole("button", { name: /Grace/ }));
  expect(screen.getByLabelText("Message")).toHaveValue("");
  fireEvent.click(screen.getByRole("button", { name: /Ada/ }));
  expect(screen.getByLabelText("Message")).toHaveValue("Only for Ada");
});

it("reaches older saves and goes back when removing the final row", async () => {
  get.mockImplementation(async (path, {params}) => path === "/saved-jobs" ?
    { data: [{ id: "j", title: params.skip ? "Older job" : "Recent job" }], headers: { "x-total-count": "101" } } :
    { data: [] });
  del.mockResolvedValue({});
  render(<Saved />);
  fireEvent.click(await screen.findByText("More saved jobs"));
  expect(await screen.findByText("Older job")).toBeVisible();
  fireEvent.click(screen.getByText("Remove"));
  expect(await screen.findByText("Recent job")).toBeVisible();
  expect(del).toHaveBeenCalledWith("/saved-jobs/j");
});

it("searches all joined groups and resets paging when the search changes", async () => {
  get.mockImplementation(async (_path, {params}) => ({ data: {
    groups: [{ id: "g", name: params.search || "Page " + params.page }], total: 55,
  }}));
  render(<Groups />);
  fireEvent.click(screen.getByText("Your groups"));
  fireEvent.click(await screen.findByText("More groups"));
  await screen.findByText("Page 2");
  fireEvent.change(screen.getByLabelText("Search groups"), { target: { value: "Quality" } });
  await screen.findByText("Quality");
  expect(get).toHaveBeenCalledWith("/groups/me/joined", { params: { search: "Quality", page: 1, page_size: 50 } });
});

it("can find a community beyond the first page when creating an event", async () => {
  get.mockImplementation(async (path, {params}) => ({ data: path === "/events" ? [] :
    { groups: [{ id: "g", name: params.search || "Team" }], total: 101 } }));
  render(<Events />);
  fireEvent.click(screen.getAllByText("Create event")[0]);
  fireEvent.change(await screen.findByLabelText("Find a community"), { target: { value: "Design" } });
  expect(await screen.findByRole("option", { name: "Design" })).toBeVisible();
});

it("keeps invalid education dates editable and does not submit them", () => {
  render(<ProfileHistory section="education" rows={[{ degree: "BSc", institution: "Uni", start_year: 2020, end_year: 2019 }]} reload={vi.fn()} />);
  fireEvent.click(screen.getByText("Edit education"));
  fireEvent.click(screen.getByText("Save education"));
  expect(screen.getByRole("alert")).toHaveTextContent("End year");
  expect(put).not.toHaveBeenCalled();
});

it("withholds purchase copy while loading, on failure and while billing is off", async () => {
  get.mockRejectedValueOnce(new Error()).mockResolvedValue({ data: { enabled: false, items: [] } });
  render(<UpgradeSheetView detail={{ reason: "HIRE_REQUIRED", message: "Upgrade now" }} onClose={vi.fn()} />);
  const sheet = within(screen.getByRole("dialog"));
  expect(sheet.queryByText("Upgrade now")).toBeNull();
  fireEvent.click(await sheet.findByText("Retry"));
  expect(await sheet.findByText(/Free during launch/)).toBeVisible();
  expect(sheet.queryByText("Upgrade now")).toBeNull();
});
