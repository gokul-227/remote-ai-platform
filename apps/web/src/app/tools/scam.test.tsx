import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { FLAGS, SOURCES, hintsFromText, verdict } from "./scam";
import { ScamCheck } from "./ScamCheck";

describe("job scam checklist", () => {
  it("links every warning sign to official advice over https", () => {
    for (const f of FLAGS) {
      expect(f.sources.length).toBeGreaterThan(0);
      for (const s of f.sources) expect(SOURCES[s].url).toMatch(/^https:\/\//);
    }
    expect(new Set(FLAGS.map((f) => f.id)).size).toBe(FLAGS.length);
  });

  it("spots likely signs in a pasted ad and stays quiet on a normal one", () => {
    const scam =
      "Earn $500 per day from home! Buy the starter kit, then deposit the cheque and buy gift cards. Reply to hr.jobs@gmail.com";
    expect(hintsFromText(scam)).toEqual(expect.arrayContaining(["fee", "cheque", "email", "easy-money"]));
    const normal =
      "We are hiring a senior backend engineer to build payment APIs in Go. Apply through our careers page.";
    expect(hintsFromText(normal)).toEqual([]);
    expect(hintsFromText("short")).toEqual([]);
  });

  it("grades the answers in plain words", () => {
    expect(verdict(0).level).toBe("none");
    expect(verdict(1).level).toBe("some");
    expect(verdict(3)).toEqual(expect.objectContaining({ level: "many" }));
    expect(verdict(3).text).toContain("3 warning signs");
  });

  it("updates the result as boxes are ticked", () => {
    render(<ScamCheck />);
    expect(screen.getByRole("status").textContent).toContain("Nothing found yet");
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[0]);
    fireEvent.click(boxes[1]);
    expect(screen.getByRole("status").textContent).toContain("2 warning signs");
    expect(screen.getByRole("heading", { name: "Why it matters" })).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Please pay the registration fee before starting work" } });
    expect(screen.getByText("Your text mentions this")).toBeTruthy();
  });
});
