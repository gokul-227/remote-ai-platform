"use client";
// Security: how protected you are, what to do next, where you are signed in and how trust adds up.
import { useEffect, useState } from "react";
import { ProgressRing } from "@/components/Motion";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { enabledProviders } from "@/lib/workos";
import { ErrorState } from "../States";
import { TwoStepCard } from "../TwoStep";
import { goRoute, useApi } from "../live";
import { Btn, Ic, Notice, Tag } from "../rap_kit";
import { AccountPage } from "./parts";

type Trust = {
  overall_score: number;
  review_count?: number;
  score_breakdown?: { factors?: { category: string; detail?: string; points: number; max: number }[] };
};
type Check = { verification_type: string; status: string; verified_at?: string | null };
const CHECKS: [key: string, name: string, text: string, icon: string][] = [
  ["EMAIL", "Email", "Shows that your email is yours", "inbox"],
  ["GITHUB", "GitHub", "Shows that the code is yours", "code"],
  ["LINKEDIN", "LinkedIn", "Shows that the career is yours", "briefcase"],
  ["SKILL_ASSESSMENT", "Skills", "Our team checks your key skills", "spark"],
];

export function Security() {
  const { user, logout } = useAuth();
  const trust = useApi<Trust>(user ? `/trust/scores/${user.id}` : null);
  const ver = useApi<Check[]>(user ? `/trust/verifications/${user.id}` : null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [methods, setMethods] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    void enabledProviders().then((p) => live && setMethods(p));
    return () => {
      live = false;
    };
  }, []);
  // A check that needs a sign-in method we don't offer could never finish.
  const checks = CHECKS.filter(
    ([k]) => !(k === "GITHUB" || k === "LINKEDIN") || !methods || methods.includes(k.toLowerCase()),
  );
  const rows = Array.isArray(ver.data) ? ver.data : [];
  const factors = trust.data?.score_breakdown?.factors ?? [];
  const request = async (t: string, name: string) => {
    setBusy(t);
    try {
      const result = await api.post<{ status: string }>("/trust/verifications", { verification_type: t });
      ver.reload();
      trust.reload();
      setNotice(
        result.data.status === "VERIFIED"
          ? "Check complete."
          : t === "GITHUB" || t === "LINKEDIN"
            ? `Almost done: sign in with ${name} once, and this check completes by itself.`
            : "Sent. Our team looks at it and tells you.",
      );
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't request that verification."));
    } finally {
      setBusy("");
    }
  };
  const signOutAll = async () => {
    setBusy("out");
    await api.post("/auth/logout-all").catch(() => {});
    await logout({ everywhere: true });
    goRoute("login");
  };
  if (!user)
    return (
      <AccountPage
        tone="green"
        title="Security"
        sub="Sign in to manage your security."
        action={<Btn onClick={() => goRoute("login")}>Sign in</Btn>}
      >
        {null}
      </AccountPage>
    );
  const score = trust.data ? Math.round(trust.data.overall_score) : null;
  return (
    <div className="rap-gig rap-ac">
      <header className="rap-ac-hero rap-ac-trust" data-tone="green">
        <div>
          <h1>Security</h1>
          <p>No password to lose. You sign in with an email code or your account.</p>
        </div>
        {score != null && (
          <div>
            <ProgressRing pct={score} size={168} stroke={15} title={`Trust score ${score} of 100`} label={score} />
            <span>Trust score</span>
          </div>
        )}
      </header>
      <section aria-labelledby="sec-checks">
        <h2 id="sec-checks">Show people you’re real</h2>
        {!!ver.error && !ver.data && <ErrorState title="We couldn’t load your checks" onRetry={ver.reload} />}
        <ul className="rap-ac-checks">
          {checks.map(([k, name, text, icon], i) => {
            const row = rows.find((v) => v.verification_type === k);
            const st = row?.status;
            const done = st === "VERIFIED";
            return (
              <li key={k} data-tone={i} data-done={done ? "" : undefined}>
                <Ic n={done ? "check" : icon} s={32} />
                <b>{name}</b>
                <span>{text}</span>
                {done ? (
                  <em>
                    Confirmed
                    {row!.verified_at &&
                      `, ${new Date(row!.verified_at).toLocaleDateString(undefined, { dateStyle: "medium" })}`}
                  </em>
                ) : st && st !== "REJECTED" && (k === "GITHUB" || k === "LINKEDIN") ? (
                  <em>Sign in with {name} to finish</em>
                ) : st === "REJECTED" ? (
                  <Btn v="gray" onClick={() => goRoute("support")}>
                    Contact support
                  </Btn>
                ) : st && k === "SKILL_ASSESSMENT" ? (
                  <em>Our team is checking</em>
                ) : (
                  <Btn
                    disabled={!!busy || ver.loading}
                    aria-label={`Check now: ${name}`}
                    onClick={() => void request(k, name)}
                  >
                    {busy === k ? "Checking…" : "Check now"}
                  </Btn>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <div className="rap-ac-two">
        <div className="rap-ac-mfa">
          <TwoStepCard />
        </div>
        <section aria-labelledby="sec-where" className="rap-ac-card">
          <h2 id="sec-where">Where you’re signed in</h2>
          <div className="rap-ac-here">
            <span className="rap-ac-ic" data-tone={1} aria-hidden="true">
              <Ic n="lock" s={26} />
            </span>
            <div>
              <b>This browser</b>
              <span>{user.email}</span>
            </div>
            <Tag v="green">Now</Tag>
          </div>
          <p>Signed in on a device you don’t know?</p>
          <Btn v="gray" disabled={busy === "out"} onClick={() => void signOutAll()}>
            Sign out everywhere
          </Btn>
        </section>
      </div>
      {factors.length > 0 && (
        <section aria-labelledby="sec-trust">
          <h2 id="sec-trust">How your trust score adds up</h2>
          <ul className="rap-ci-learn">
            {factors.map((f) => (
              <li key={f.category}>
                <b>{f.category}</b>
                <span>
                  {f.points} of {f.max}
                </span>
                <i aria-hidden="true">
                  <i style={{ width: `${f.max ? (f.points / f.max) * 100 : 0}%` }} />
                </i>
                {f.detail && <small>{f.detail}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="sec-how">
        <h2 id="sec-how">How we protect you</h2>
        <ul className="rap-ac-facts">
          <li>
            <Ic n="lock" s={28} />
            <b>No passwords</b>
            <span>Nothing that can leak.</span>
          </li>
          <li>
            <Ic n="wallet" s={28} />
            <b>No money held</b>
            <span>Sign a contract before you work or pay.</span>
          </li>
          <li>
            <Ic n="history" s={28} />
            <b>Staff actions recorded</b>
            <span>Sensitive ones are always logged.</span>
          </li>
        </ul>
      </section>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
