"use client";

// Free -> Premium conversion: the upgrade sheet shown when a weekly allowance
// runs out, the "Try Premium" menu entry and the Premium badge. Prices always
// come from the billing catalogue (/billing/catalog); checkout is the existing
// POST /billing/checkout. Events go to our own /analytics/events only.
import { useEffect, useState } from "react";
import Link from "next/link";
import { extractErrorMessage } from "@/lib/api";
import { priceLabel, type Catalog } from "@/lib/billing";
import { UPGRADE_EVENT, track, type UpgradeDetail, type UpgradeReason } from "@/lib/analytics";
import { useAuth } from "@/lib/auth";
import { useApi } from "./live";
import { Btn, Modal } from "./rap_kit";
import { startCheckout, type MyBilling } from "./rap_billing";

export const PREMIUM_PLAN = "plus_monthly";

/** Billing on and whether the signed-in member has Premium (the `premium_badge` grant). */
export function usePremium(): { enabled: boolean; premium: boolean; loading: boolean } {
  const { user } = useAuth();
  const q = useApi<MyBilling>(user ? "/billing/me" : null);
  const premium = !!q.data?.entitlements?.some((e) => e.key === "premium_badge");
  return { enabled: !!q.data?.enabled, premium, loading: q.loading };
}

const HEADINGS: Record<UpgradeReason, string> = {
  APPLICATION_LIMIT: "You've used this week's free applications",
  AI_ALLOWANCE_USED: "You've used this week's free AI call",
  HIRE_REQUIRED: "Hiring needs a Hire plan",
  HIRE_PRO_REQUIRED: "Candidate search is part of Hire Pro",
  NO_SEAT: "No free seat on your organisation's plan",
};

/** Which plan the sheet offers for each reason (NO_SEAT offers none: the owner adds seats). */
const OFFER: Record<UpgradeReason, { monthly: string; yearly: string; label: string } | null> = {
  APPLICATION_LIMIT: { monthly: PREMIUM_PLAN, yearly: "plus_yearly", label: "Plus" },
  AI_ALLOWANCE_USED: { monthly: PREMIUM_PLAN, yearly: "plus_yearly", label: "Plus" },
  HIRE_REQUIRED: { monthly: "hire", yearly: "hire_yearly", label: "Hire" },
  HIRE_PRO_REQUIRED: { monthly: "hire_pro", yearly: "hire_pro_yearly", label: "Hire Pro" },
  NO_SEAT: null,
};

/** Listens for the API client's "allowance used up" event and offers Premium. */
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
    return () => window.removeEventListener(UPGRADE_EVENT, on);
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
  const yearly = offer && cat.data?.items.find((i) => i.slug === offer.yearly && i.is_active);
  const slug = offer?.monthly ?? PREMIUM_PLAN;
  const canBuy = !!cat.data?.enabled && !!plan;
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
    <Modal open onClose={onClose} title={HEADINGS[detail.reason]}>
      <div data-testid="upgrade-sheet" className="space-y-3 text-sm">
        {detail.message && <p className="text-slate-700">{detail.message}</p>}
        {!offer ? (
          <p className="text-slate-600">The organisation&apos;s owner can add seats or free one in Settings &gt; Team.</p>
        ) : cat.loading ? (
          <p className="text-slate-500">Loading prices…</p>
        ) : plan ? (
          <div className="rounded-lg border border-slate-200 p-4">
            <p className="font-semibold">{plan.name}</p>
            <p className="text-lg font-bold" data-testid="upgrade-price">
              {priceLabel(plan)}
            </p>
            {yearly && <p className="text-slate-500">or {priceLabel(yearly)} billed yearly</p>}
            {plan.trial_days ? (
              <p className="text-slate-600">{plan.trial_days}-day free trial, once per member</p>
            ) : null}
            {plan.description && <p className="mt-2 text-slate-700">{plan.description}</p>}
            <p className="mt-2 text-xs text-slate-500">Renews until you cancel in Settings &gt; Billing.</p>
          </div>
        ) : (
          <p className="text-slate-600">{offer.label} isn&apos;t available to buy right now.</p>
        )}
        {err && (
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

/** "Premium" chip shown next to a paying member's name. */
export function PremiumBadge() {
  return (
    <span
      data-testid="premium-badge"
      className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
    >
      Plus
    </span>
  );
}

/** Account menu / profile card entry: "Try Premium" for free members, the badge for Premium. */
export function PremiumEntry({ where }: { where: string }) {
  const { enabled, premium, loading } = usePremium();
  if (loading || !enabled) return null;
  if (premium) return <PremiumBadge />;
  return (
    <Link
      href="/upgrade"
      data-testid="try-premium"
      className="rap-try-premium"
      onClick={() => track("upgrade_clicked", { source: where })}
    >
      Try Plus
    </Link>
  );
}
