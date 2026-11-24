"use client";

import { useState } from "react";
import { extractErrorMessage } from "@/lib/api";
import { track } from "@/lib/analytics";
import { useAuth } from "@/lib/auth";
import { rememberReturnTo } from "@/figma/live";
import { setPendingCheckout, startCheckout } from "@/figma/rap_billing";

/** Straight to Stripe checkout for members; signed-out visitors sign up first, then checkout starts. */
export function CheckoutButton({ plan, label, source }: { plan: string; label: string; source: string }) {
  const { user, loading } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setErr("");
    track("upgrade_clicked", { source, plan });
    if (!user) {
      setPendingCheckout(plan);
      rememberReturnTo("billing");
      window.location.assign("/#register");
      return;
    }
    setBusy(true);
    track("checkout_started", { source, plan });
    try {
      await startCheckout(plan);
    } catch (e) {
      setErr(extractErrorMessage(e, "Checkout didn't open. Nothing was charged."));
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        data-testid={`choose-${plan}`}
        disabled={busy || loading}
        onClick={go}
        className="inline-flex justify-center rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Opening checkout…" : label}
      </button>
      {err && (
        <span role="alert" className="text-xs text-red-700">
          {err}
        </span>
      )}
    </span>
  );
}
