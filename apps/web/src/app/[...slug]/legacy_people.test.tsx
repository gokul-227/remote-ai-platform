import { expect, it } from "vitest";
import LegacyPath from "./page";
import LegacyRedirect from "./LegacyRedirect";

const resolve = (...slug: string[]) => LegacyPath({ params: Promise.resolve({ slug }) });

it.each(["people", "engineers", "freelancers", "professionals"])("routes /%s to the directory", async (path) => {
  const page = await resolve(path);
  expect(page.type).toBe(LegacyRedirect);
  expect(page.props.route).toBe("engineers");
});

it("leaves /people/[id] to its public page and preserves legacy profile links", async () => {
  await expect(resolve("people", "example")).rejects.toThrow(/404/);
  for (const alias of ["professionals", "engineers"]) {
    expect((await resolve(alias, "example")).props.route).toBe("engineer/example");
  }
});

it.each([["freelance", "work"], ["workplace", "workspace"], ["engineer/workspace", "workspace"]])("opens the menu place typed as /%s", async (path, route) => {
  expect((await resolve(...path.split("/"))).props.route).toBe(route);
});
