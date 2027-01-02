"use client";

import Link from "@/components/QuietLink";
import { plans, features, labels } from "@/lib/billing";
import { useAuth } from "@/lib/auth";
import { Ic } from "@/figma/icons";
import { TrackedLink } from "@/components/TrackedLink";

const faq = "Paid plans are free while we launch. We will tell you before any charge.";

/**
 * The launch plans while billing is off (the only state this view is shown in). Every plan is free
 * during launch (OD-RAP-02), so no price is shown: prices appear only once billing is switched on,
 * from the same price list (plans.json) checkout charges.
 */
export function LaunchPlans({
  account = false,
  compare = false,
  current,
  offline = false,
  underHero = false,
}: {
  account?: boolean;
  /** The page already has its h1 (the public pricing hero). */
  underHero?: boolean;
  compare?: boolean;
  current?: string;
  offline?: boolean;
}) {
  const { user } = useAuth();
  if (!plans.length) return <p role="alert">Plans are unavailable. Please try again later.</p>;
  const Name = account ? "h2" : "h3";
  const Heading = account || underHero ? "h2" : "h1";
  // In the account, only the member's own plan: nothing is sold during launch, so six cards that all say
  // "free" only look unfinished (flows.md broken #12). Compare plans opens the full list.
  const shown = account ? [plans.find((p) => p.name === current) ?? plans[0]] : plans;
  return (
    <article className="launch-plans">
      <Heading className={underHero ? "sr-only" : undefined}>{account ? "Plans" : compare ? "Compare plans" : "Pricing"}</Heading>
      {offline && <p role="alert">Live billing details are unavailable. You can still compare launch plans.</p>}
      <p role="status">{account ? faq : `${faq} Nothing can be bought or charged now.`}</p>
      <ul className={account ? "launch-grid" : "launch-grid launch-grid--rich"} aria-label="Plans" aria-live="polite">
        {shown.map((plan) => (
          <li key={plan.name} aria-current={current === plan.name ? "true" : undefined}>
            {current === plan.name && <span>Current plan</span>}
            <div className="launch-name">
              <Name>{plan.name}</Name>
              {plan.monthly_cents !== 0 && <span>Free during launch</span>}
            </div>
            {/* Every plan, custom ones too, is free while nothing can be bought: no sales contact step. */}
            <strong>{plan.monthly_cents === 0 ? "No charge" : "Free now"}</strong>
            <p>{!account && <Ic n="briefcase" s={20} />}{plan.limits.applications_daily} applications a day</p>
            <p>{!account && <Ic n="spark" s={20} />}{plan.limits.resume_rewrites_monthly} AI resume rewrites a month</p>
            <p>
              {!account && <Ic n="layers" s={20} />}
              {plan.limits.storage_gb} GB of storage ·{" "}
              {plan.limits.team_seats === 1 ? "1 seat" : plan.limits.team_seats + " seats"}
            </p>
          </li>
        ))}
      </ul>
      {account ? (
        <Link className="launch-action" href="/pricing">
          Compare plans
        </Link>
      ) : (
        <>
          <div className="launch-panel">
            <h2>Plan limits</h2>
            <p>Search and view jobs, build a profile and message your connections on every plan.</p>
            <p>
              These are planned limits; no feature needs a paid plan today. Prices will be shown here before
              paid plans go on sale.
            </p>
            <div className="launch-scroll" role="region" aria-label="Plan limits" tabIndex={0}>
              <table aria-label="Planned limits">
                <thead>
                  <tr>
                    <th scope="col">Feature</th>
                    {plans.map((plan) => (
                      <th key={plan.name} scope="col">
                        {plan.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {features.map((key) => (
                    <tr key={key}>
                      <th scope="row">{labels[key]}</th>
                      {plans.map((plan) => (
                        <td key={plan.name}>{plan.limits[key].toLocaleString("en-GB")}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TrackedLink
              className="launch-action"
              href={user ? "/#billing" : "/#register"}
              event="cta_clicked"
              properties={{ source: compare ? "upgrade_page" : "pricing_page", cta: user ? "billing" : "signup" }}
            >
              {user ? "View my plan" : "Join free"}
            </TrackedLink>
          </div>
          <section className="launch-panel">
            <h2>Frequently asked questions</h2>
            <details open>
              <summary>Will I be charged?</summary>
              <p>{faq}</p>
            </details>
            <details>
              <summary>What will paid plans cost?</summary>
              <p>
                Prices will be shown here, in euros, before paid plans go on sale. Paying yearly will cost the same as
                ten months.
              </p>
            </details>
            <details>
              <summary>Can I use as much AI as I want?</summary>
              <p>Existing AI limits still apply. The plan limits above do not apply during launch.</p>
            </details>
            <details>
              <summary>Do paid placements change search results?</summary>
              <p>Paid placements are always labelled as paid. They do not change the order of regular results.</p>
            </details>
            <p>
              <Link href="/terms#paid-services">Terms of Service, Paid services</Link> ·{" "}
              <Link href="/employer-terms">Job Posting and Employer Terms</Link>
            </p>
          </section>
        </>
      )}
    </article>
  );
}
