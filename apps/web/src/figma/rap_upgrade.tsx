"use client";

// Free -> paid conversion (launch plans, OD-RAP-01: Plus, Pro, Max, Ultra): the upgrade sheet shown when an
// allowance runs out or hiring needs a plan, the "Upgrade" menu entry and the plan badge. Prices always
// come from the billing catalogue (/billing/catalog); checkout is the existing
// POST /billing/checkout. Events go to our own /analytics/events only.
import { useEffect, useState } from "react";
import Link from "@/components/QuietLink";
import { extractErrorMessage } from "@/lib/api";
import { priceLabel, slug, type Catalog } from "@/lib/billing";
import { UPGRADE_EVENT, track, type UpgradeDetail, type UpgradeReason } from "@/lib/analytics";
import { useAuth } from "@/lib/auth";
import { useApi } from "./live";
import { Btn, Modal } from "./rap_kit";
import { startCheckout, type MyBilling } from "./rap_billing";

/** The launch plans' checkout slugs, built from the one price list (plans.json) as the API builds them. */
export const PLAN_SLUGS = {
  plus: slug({ name: "Plus" }, false),
  pro: slug({ name: "Pro" }, false),
  max: slug({ name: "Max" }, false),
  ultra: slug({ name: "Ultra" }, false),
} as const;
/** The cheapest plan that lifts the weekly application and AI allowances. */
export const PREMIUM_PLAN = PLAN_SLUGS.plus;

/** Billing on, whether the signed-in member has a paid plan (the `premium_badge` grant) and its name. */
export function usePremium(): { enabled: boolean; premium: boolean; plan?: string; loading: boolean } {
  const { user } = useAuth();
  const q = useApi<MyBilling>(user ? "/billing/me" : null);
  const premium = !!q.data?.entitlements?.some((e) => e.key === "premium_badge");
  const plan = q.data?.subscriptions?.find((s) => ["active", "trialing", "past_due"].includes(s.status))?.plan_name;
  return { enabled: !!q.data?.enabled, premium, plan, loading: q.loading };
}

const HEADINGS: Record<UpgradeReason, string> = {
  APPLICATION_LIMIT: "You've used this week's free applications",
  AI_ALLOWANCE_USED: "You've used this week's free AI call",
  HIRE_REQUIRED: "Hiring needs Max or Ultra",
  HIRE_PRO_REQUIRED: "Talent search is part of Ultra",
  JOB_LIMIT: "Your plan's active job limit is reached",
  NO_SEAT: "No free seat on your organisation's plan",
};

/** Which plan the sheet offers for each reason (NO_SEAT offers none: the owner adds seats). */
const OFFER: Record<UpgradeReason, { monthly: string; label: string } | null> = {
  APPLICATION_LIMIT: { monthly: PREMIUM_PLAN, label: "Plus" },
  AI_ALLOWANCE_USED: { monthly: PREMIUM_PLAN, label: "Plus" },
  HIRE_REQUIRED: { monthly: PLAN_SLUGS.max, label: "Max" },
  HIRE_PRO_REQUIRED: { monthly: PLAN_SLUGS.ultra, label: "Ultra" },
  JOB_LIMIT: { monthly: PLAN_SLUGS.ultra, label: "Ultra" },
  NO_SEAT: null,
};

/** Listens for the API client's "upgrade needed" event and offers the matching plan. */
export function UpgradeSheet() {
  const [detail, setDetail] = useState<UpgradeDetail | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<UpgradeDetail>).detail;
      if (!d) return;
      setDetail(d);
      track("upgrade_prompt_shown", { source: d.reason });
    };
    window.addEventListener(UPGRADE_EVENT, on);
    const close = () => setDetail(null);
    window.addEventListener("hashchange", close);
    window.addEventListener("popstate", close);
    return () => {
      window.removeEventListener(UPGRADE_EVENT, on);
      window.removeEventListener("hashchange", close);
      window.removeEventListener("popstate", close);
    };
  }, []);
  return <UpgradeSheetView detail={detail} onClose={() => setDetail(null)} />;
}

export function UpgradeSheetView({ detail, onClose }: { detail: UpgradeDetail | null; onClose: () => void }) {
  const cat = useApi<Catalog>(detail ? "/billing/catalog" : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!detail) return null;
  const offer = OFFER[detail.reason];
  const plan = offer && cat.data?.items.find((i) => i.slug === offer.monthly && i.is_active);
  const slug = offer?.monthly ?? PREMIUM_PLAN;
  const enabled = !!cat.data?.enabled && !cat.error && !cat.loading;
  const canBuy = enabled && !!plan;
  const buy = async () => {
    setErr("");
    setBusy(true);
    track("upgrade_clicked", { source: detail.reason, plan: slug });
    try {
      track("checkout_started", { source: detail.reason, plan: slug });
      await startCheckout(slug);
    } catch (e) {
      setErr(extractErrorMessage(e, "Checkout didn't open. Nothing was charged."));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={
        enabled ? HEADINGS[detail.reason] : cat.data?.enabled === false ? "Plans during launch" : "Plan availability"
      }
    >
      <div data-testid="upgrade-sheet" className="space-y-3 text-sm">
        {enabled && detail.message && <p className="text-slate-700">{detail.message}</p>}
        {cat.loading ? (
          <p role="status">Checking plans…</p>
        ) : cat.error || !cat.data ? (
          <p role="alert">
            Couldn’t load the plans.{" "}
            <button className="underline" onClick={cat.reload}>
              Retry
            </button>
          </p>
        ) : !enabled ? (
          <p>Free during launch. Existing usage limits still apply.</p>
        ) : !offer ? (
          <p className="text-slate-600">
            The organisation&apos;s owner can add seats or free one in Settings &gt; Team.
          </p>
        ) : plan ? (
          <div className="rounded-lg border border-slate-200 p-4">
            <p className="font-semibold">{plan.name}</p>
            <p className="text-lg font-bold" data-testid="upgrade-price">
              {priceLabel(plan)}
            </p>
            {plan.description && <p className="mt-2 text-slate-700">{plan.description}</p>}
            <p className="mt-2 text-xs text-slate-500">Monthly. Renews until you cancel in Settings &gt; Billing.</p>
          </div>
        ) : (
          <p className="text-slate-600">{offer.label} isn&apos;t available to buy right now.</p>
        )}
        {enabled && err && (
          <p role="alert" className="text-red-700">
            {err}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {canBuy && (
            <Btn onClick={buy} disabled={busy}>
              {busy ? "Opening checkout…" : `Get ${offer?.label ?? "Plus"}`}
            </Btn>
          )}
          <Link className="text-sm font-semibold text-link underline" href="/upgrade">
            Compare plans
          </Link>
          <button type="button" className="text-sm text-slate-500" onClick={onClose}>
            Not now
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** The plan's name as a chip next to a paying member's name ("Plus", "Pro", …). */
export function PremiumBadge({ plan = "Paid plan" }: { plan?: string }) {
  return (
    <span
      data-testid="premium-badge"
      className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
    >
      {plan}
    </span>
  );
}

/** Account menu / profile card entry: "Upgrade" for free members, the badge for paying members. */
export function PremiumEntry({ where }: { where: string }) {
  const { enabled, premium, plan, loading } = usePremium();
  if (loading || !enabled) return null;
  if (premium) return <PremiumBadge plan={plan} />;
  return (
    <Link
      href="/upgrade"
      data-testid="try-premium"
      className="rap-try-premium"
      onClick={() => track("upgrade_clicked", { source: where })}
    >
      Upgrade
    </Link>
  );
}
