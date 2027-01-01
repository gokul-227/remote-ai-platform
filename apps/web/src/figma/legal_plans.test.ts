import { describe, expect, it } from "vitest";
import catalogue from "../../../api/app/domains/payments/plans.json";
import { TERMS } from "./legal_content";

// F070: the terms name the plans from the one price list (plans.json), like the pricing page and the console.
describe("plan names in the terms", () => {
  const paid = TERMS.find((s) => s.h === "Paid services")!.body[0] as string;

  it("lists every plan on sale, in price-list order, and the plan agreed by contact", () => {
    const sold = catalogue.filter((p) => (p.monthly_cents ?? 0) > 0).map((p) => p.name);
    const words = ["zero", "one", "two", "three", "four", "five", "six"];
    expect(paid).toContain(`as ${words[sold.length]} subscription plans`);
    expect(paid).toContain(`${sold.slice(0, -1).join(", ")} and ${sold[sold.length - 1]}`);
    for (const p of catalogue.filter((x) => x.monthly_cents === null)) expect(paid).toContain(`a ${p.name} plan`);
  });

  it("reads exactly as before for the current price list", () => {
    expect(paid).toMatch(/^Remote AI Platform .* four subscription plans, paid monthly or yearly: Plus, Pro, Max and Ultra, and a Business plan by agreement\. While billing is off/);
  });
});
