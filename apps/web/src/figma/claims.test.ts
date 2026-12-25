import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Product copy must not promise what the platform doesn't do (launch contract,
// Phase 02): money is not held or moved, the public job feed is not
// personalised, and there are no audited usage statistics or certifications.
// Scans the product UI (src/figma) and the public site (src/app, src/components), recursively.
const src = join(__dirname, "..");
const sources = ["figma", "app", "components"].flatMap((root) =>
  (readdirSync(join(src, root), { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => ({ f: `${root}/${f}`, text: readFileSync(join(src, root, f), "utf8") })),
);

const banned: [RegExp, string][] = [
  [/escrow-backed|funds are held until/i, "claims payments are held in escrow"],
  [/top job picks for you/i, "calls the unpersonalised feed personal picks"],
  [/\b\d+(\.\d+)?\s?[KM]\+/, "unverified usage statistic"],
  [/SOC ?2|ISO ?27001/i, "unaudited certification claim"],
  [/guaranteed? (job|hire|placement|income)/i, "guaranteed outcome"],
  // Owner decision (Nov 2026): applications beyond 30 a week and AI beyond one
  // call a week are paid, so copy may not promise they are free.
  [/applying[^.]*(is|are) (always free|never paid|free)\b/i, "claims applying is always free"],
  [/(applications?|applying)[^.]*never (need|needs|require|requires) payment/i, "claims applying never needs payment"],
  [/unlimited (free )?applications? for free|free unlimited applications?/i, "claims unlimited free applications"],
  // Applying opens a form (note, screening questions); imported jobs apply on the source site.
  [/one-click appl/i, "claims one-click applications"],
  [/monthly AI allowance/i, "AI is one free call a week, not a monthly allowance"],
  // RAP-F-047: a domain check proves control of a domain, not who the organization is.
  [/verified (company|employer|business|organi[sz]ation)/i, "claims more than domain control"],
];

describe("product copy", () => {
  it.each(banned)("never %s", (pattern, why) => {
    const hits = sources.filter(({ text }) => pattern.test(text)).map(({ f }) => f);
    expect(hits, why).toEqual([]);
  });
});
