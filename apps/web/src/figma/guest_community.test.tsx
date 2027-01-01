import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...a) },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null, loading: false }) }));
import { GuestCommunity } from "./GuestCommunity";
import { Art, CATS, artForIcon, catFor } from "@/components/Art";
import { EmptyState } from "./States";
import { PageHero } from "@/components/PageHero";

describe("groups for a visitor", () => {
  beforeEach(() => get.mockReset());
  it("shows real public groups and upcoming events, not only a sign-in box", async () => {
    get.mockResolvedValue({
      data: {
        groups: [{ id: "g1", name: "Remote Python", category: "technology", description: "Tips", member_count: 3 }],
        events: [{ id: "e1", title: "Monthly meetup", starts_at: "2027-02-01T18:00:00Z" }],
      },
      headers: {},
    });
    render(<GuestCommunity />);
    expect(screen.getByRole("heading", { level: 1, name: "Find your community" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Remote Python/ })).toHaveAttribute("href", "/groups/g1");
    expect(screen.getByText(/Technology · 3 members/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Monthly meetup/ })).toHaveAttribute("href", "/events/e1");
    expect(screen.getByRole("button", { name: "Create free account" })).toBeInTheDocument();
    expect(get.mock.calls[0][0]).toBe("/public/community");
  });
  it("explains an empty directory instead of showing nothing", async () => {
    get.mockResolvedValue({ data: { groups: [], events: [] }, headers: {} });
    render(<GuestCommunity />);
    expect(await screen.findByText(/No public groups yet/)).toBeInTheDocument();
    expect(screen.getByText(/No public events are scheduled/)).toBeInTheDocument();
  });
});

describe("visual layer", () => {
  it("gives a name the same category colour every time", () => {
    expect(catFor("Northwind Labs")).toBe(catFor("northwind labs "));
    expect(CATS).toContain(catFor("Anything"));
  });
  it("draws pictures from theme tokens only, so dark mode gets its own colours", () => {
    const svg = renderToStaticMarkup(<Art name="home" />);
    expect(svg).toContain('aria-hidden="true"');
    const colours = [...svg.matchAll(/fill:(#[0-9a-f]{3,8})/gi)].map((m) => m[1].toLowerCase());
    expect(new Set(colours)).toEqual(new Set(["#0b1b3a"])); // the card shadow, drawn at 10% opacity
  });
  it("renders a page head with its picture and the category colour", () => {
    const html = renderToStaticMarkup(<PageHero title="Jobs" art="jobs" sub="Find work" />);
    expect(html).toContain('data-cat="blue"');
    expect(html).toContain('data-art="jobs"');
    expect(html).toContain("<h1");
  });
  it("gives every empty state the picture of its place, still with words and an action", () => {
    expect(artForIcon("bell")).toBe("alerts");
    expect(artForIcon("unknown-icon")).toBe("empty");
    const html = renderToStaticMarkup(<EmptyState icon="calendar" title="No events yet" text="Create one" action={<button>Create event</button>} />);
    expect(html).toContain('data-art="events"');
    expect(html).toContain("No events yet");
    expect(html).toContain("Create event");
  });
});
