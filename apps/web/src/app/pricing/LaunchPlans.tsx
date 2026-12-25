"use client";

import Link from "next/link";
import { useState } from "react";
import { plans, features, labels, price, contact } from "@/lib/billing";
import { useAuth } from "@/lib/auth";
import { TrackedLink } from "@/components/TrackedLink";

const faq = "Paid plans are free while we launch. We will tell you before any charge.";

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
  const [yearly, setYearly] = useState(false);
  if (!plans.length) return <p role="alert">Plans are unavailable. Please try again later.</p>;
  const Heading = account || underHero ? "h2" : "h1";
  return (
    <article className="launch-plans">
      <Heading>{account ? "Plans" : compare ? "Compare plans" : "Pricing"}</Heading>
      {offline && <p role="alert">Live billing details are unavailable. You can still compare launch plans.</p>}
      <p role="status">{faq} Nothing can be bought or charged now.</p>
      <p>
        These are planned prices and limits. During launch, only existing usage limits apply. Prices are in euros and
        are the final amount you pay, including any VAT that applies.
      </p>
      <div className="launch-period" role="group" aria-label="Price period">
        {[false, true].map((value) => (
          <button key={String(value)} type="button" aria-pressed={yearly === value} onClick={() => setYearly(value)}>
            {value ? "Yearly" : "Monthly"}
          </button>
        ))}
        <span>Get 2 months free with yearly plans.</span>
      </div>
      <ul className="launch-grid" aria-label="Plans" aria-live="polite">
        {plans.map((plan) => (
          <li key={plan.name} aria-current={current === plan.name ? "true" : undefined}>
            {current === plan.name && <span>Current plan</span>}
            <div className="launch-name">
              <h3>{plan.name}</h3>
              {plan.monthly_cents !== 0 && <span>Free during launch</span>}
            </div>
            <strong>{plan.monthly_cents === null ? <a href={contact}>Contact us</a> : price(plan, yearly)}</strong>
            <p>{plan.limits.applications_daily} applications a day</p>
            <p>{plan.limits.resume_rewrites_monthly} AI resume rewrites a month</p>
            <p>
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
              <summary>How does yearly pricing work?</summary>
              <p>You pay for 10 months and get 12 months. All prices are in euros.</p>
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
