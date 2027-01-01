import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { AuthFlow } from "@/figma/rap_auth";
import { inviteHeaders } from "@/lib/referral";
import { TextTool } from "../tools/Tools";
import Page from "./page";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null, login: vi.fn() }) }));
vi.mock("@/lib/workos", () => ({ WORKOS_ENABLED: false }));
vi.mock("@/lib/supabase", async (original) => ({
  ...(await original<typeof import("@/lib/supabase")>()),
  enabledOAuthProviders: async () => [],
  supabase: {
    auth: {
      signInWithOtp: async () => ({}),
      verifyOtp: async () => ({ data: { session: { access_token: "test-session" } } }),
    },
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  localStorage.removeItem("pending_registration");
  window.history.replaceState(null, "", "/");
});

it.each(["invitation", "resume"])(
  "completes %s registration with the intended destination and first request",
  async (source) => {
    const invite = source === "invitation";
    const code = "c".repeat(24);
    window.history.replaceState(null, "", invite ? "/join?ref=" + code : "/tools/resume-checker");
    const view = render(invite ? <Page /> : <TextTool resume />);
    const link = screen.getByText(invite ? "Create a free account" : "Create a free profile from this resume");
    if (invite) {
      const schema = document.querySelector('script[type="application/ld+json"]')!;
      expect(JSON.parse(schema.textContent!).url).toMatch(/\/join$/);
      expect(schema.textContent).not.toContain(code);
    }
    expect(inviteHeaders()).toEqual({});
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    window.history.replaceState(null, "", link.getAttribute("href")!);
    view.unmount();
    const go = vi.fn();
    const get = vi
      .spyOn(axios, "get")
      .mockResolvedValue({ data: { email: "member@example.org", full_name: "Test User", role: "ENGINEER" } });
    render(<AuthFlow route="register" go={go} />);
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Test User" } });
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "member@example.org" } });
    fireEvent.click(screen.getByText("Email me a sign-up code"));
    fireEvent.change(await screen.findByLabelText("Sign-in code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByText("Verify and continue"));
    await waitFor(() => expect(go).toHaveBeenCalledWith(invite ? "onboarding" : "onboarding/resume"));
    const headers = { Authorization: "Bearer test-session", "X-Rap-Landing": expect.stringContaining("landing") };
    expect(get).toHaveBeenNthCalledWith(1, expect.stringMatching(/\/auth\/me$/), {
      headers: invite ? { ...headers, "X-RAP-Referral": code } : headers,
    });
    expect(inviteHeaders()).toEqual({});
  },
);
