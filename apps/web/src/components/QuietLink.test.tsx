import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import Link from "./QuietLink";

const seen = vi.hoisted(() => [] as unknown[]);
vi.mock("next/link", () => ({ default: (props: { prefetch?: unknown }) => (seen.push(props.prefetch), null) }));

it("does not preload the page behind a link unless asked to", () => {
  renderToStaticMarkup(<><Link href="/jobs">Jobs</Link><Link href="/jobs" prefetch>Jobs</Link></>);
  expect(seen).toEqual([false, true]);
});
