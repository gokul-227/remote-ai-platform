import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useTuckOnScroll } from "./assistant/Assistant";

function scrollTo(el: HTMLElement, top: number) {
  el.scrollTop = top;
  el.dispatchEvent(new Event("scroll"));
}

describe("assistant bubble tucks away while scrolling down", () => {
  it("tucks on scroll down and stays tucked until the reader scrolls up", () => {
    const box = document.createElement("div");
    document.body.appendChild(box);
    const { result } = renderHook(() => useTuckOnScroll());
    expect(result.current).toBe(false);
    act(() => scrollTo(box, 0));
    act(() => scrollTo(box, 200));
    expect(result.current).toBe(true);
    act(() => scrollTo(box, 100));
    expect(result.current).toBe(false);
    act(() => scrollTo(box, 400));
    expect(result.current).toBe(true);
    act(() => scrollTo(box, 400));
    expect(result.current).toBe(true);
    act(() => scrollTo(box, 0));
    expect(result.current).toBe(false);
  });
});
