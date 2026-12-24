import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { REVIEW_NOT_COUNTED, ReviewTrustNote } from "./review_trust_note";

describe("ReviewTrustNote", () => {
  it("labels a review that does not count toward the trust score", () => {
    render(<ReviewTrustNote review={{ counts_toward_trust: false }} />);
    expect(screen.getByText(REVIEW_NOT_COUNTED)).toBeTruthy();
  });

  it("shows nothing for a contract-linked review", () => {
    const { container } = render(<ReviewTrustNote review={{ counts_toward_trust: true }} />);
    expect(container.textContent).toBe("");
  });
});
