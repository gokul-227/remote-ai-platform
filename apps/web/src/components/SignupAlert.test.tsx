import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AlertContext, SignupAlert } from "./SignupAlert";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ default: { post } }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ loading: false }) }));

it("offers the topic after signup and only saves on consent", async () => {
  render(<AlertContext name="Python" query="python" />);
  render(<SignupAlert created={new Date().toISOString()} />);
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Email me new Python jobs"));
  expect(await screen.findByText("Weekly job alert saved.")).toBeTruthy();
  expect(post).toHaveBeenCalledWith("/jobs/saved-searches", {
    name: "Python", frequency: "weekly", alerts: true, params: { query: "python" },
  });
});
