"use client";

import { useAuth } from "@/lib/auth";
import { TrackedLink } from "./TrackedLink";

export const BENEFITS = [
  ["Job alerts", "Get new roles like this daily or weekly, in the app or by email."],
  ["Easy Apply", "Apply to jobs posted here with your saved profile."],
  ["AI match", "See how your profile matches each job, and why."],
] as const;

/** Signed-out visitors on a public job page: what a free account adds, then sign-up that returns here. */
export function JobSignupBenefits({ id }: { id: string }) {
  const { user } = useAuth();
  if (user) return null;
  return (
    <div data-testid="signup-benefits" className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
      <ul className="grid gap-3 sm:grid-cols-3">
        {BENEFITS.map(([title, text]) => (
          <li key={title}>
            <p className="font-semibold">{title}</p>
            <p className="text-sm text-slate-600">{text}</p>
          </li>
        ))}
      </ul>
      <TrackedLink
        href="/#register"
        returnTo={`jobdetail/${id}`}
        event="cta_clicked"
        properties={{ source: "public_job", cta: "signup_benefits" }}
        className="mt-3 inline-flex text-sm font-semibold text-link underline"
      >
        Create a free account
      </TrackedLink>
    </div>
  );
}
