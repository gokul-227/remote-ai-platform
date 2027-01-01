import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FirstRun } from "./FirstRun";

vi.mock("./live", () => ({ useApi: () => ({ data: [] }) }));

it("leads with job tasks for a member without activity and keeps the screen below", () => {
  render(<FirstRun><p>Social posts</p></FirstRun>);
  expect(screen.getByRole("heading", { name: "Jobs for you" })).toBeTruthy();
  for (const label of ["Create a job alert", "Upload your resume", "Job tracker"])
    expect(screen.getByRole("link", { name: label })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Jobs for you" }).compareDocumentPosition(screen.getByText("Social posts")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
