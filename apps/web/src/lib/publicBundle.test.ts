import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// F063: signed-out pages must not download member-only code up front. The Supabase client
// (~80 kB gzipped) used to ride along with every public page through lib/api.ts. Walk the
// static imports of every page and layout (dynamic import() is allowed: it loads on demand)
// and fail if one reaches it. The sign-in callback page needs it and is left out.
const SRC = path.resolve(__dirname, "..");
const APP = path.join(SRC, "app");
const ALLOWED_ENTRIES = new Set(["auth/callback/page.tsx", "contacts/callback/page.tsx"]);
const FORBIDDEN = "@supabase/supabase-js";

function entries(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return entries(full);
    return /^(page|layout|not-found|global-error)\.tsx?$/.test(name) ? [full] : [];
  });
}

function resolve(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const file = base + ext;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

/** Static value imports and re-exports (not `import type`, not dynamic import()). */
function staticImports(source: string): string[] {
  const specs: string[] = [];
  const re = /^\s*(?:import|export)\s+(?!type\s)(?:[^;]*?\sfrom\s+)?["']([^"']+)["']/gm;
  for (let m = re.exec(source); m; m = re.exec(source)) specs.push(m[1]);
  return specs;
}

function reachesForbidden(entry: string): string[] | null {
  const seen = new Set<string>();
  const walk = (file: string, trail: string[]): string[] | null => {
    if (seen.has(file)) return null;
    seen.add(file);
    for (const spec of staticImports(readFileSync(file, "utf8"))) {
      if (spec === FORBIDDEN) return [...trail, file];
      const next = resolve(file, spec);
      if (next && !next.includes(".test.")) {
        const hit = walk(next, [...trail, file]);
        if (hit) return hit;
      }
    }
    return null;
  };
  return walk(entry, []);
}

describe("public page scripts", () => {
  it("never load the Supabase client up front", () => {
    const offenders = entries(APP)
      .filter((file) => !ALLOWED_ENTRIES.has(path.relative(APP, file).split(path.sep).join("/")))
      .map((file) => reachesForbidden(file))
      .filter((trail): trail is string[] => trail !== null)
      .map((trail) => trail.map((f) => path.relative(SRC, f)).join(" -> "));
    expect(offenders).toEqual([]);
  });
});
