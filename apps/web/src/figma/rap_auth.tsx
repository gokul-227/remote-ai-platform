import { useState, useEffect } from "react";
import { Ic, Logo, inputCls } from "./rap_kit";
import {
  supabase,
  fetchBackendUser,
  applyPendingRegistration,
  enabledOAuthProviders,
  rememberOAuthSignUp,
  type OAuthProvider,
} from "@/lib/supabase";
import { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { rememberInvite } from "@/lib/referral";
import { registrationRoute, takeReturnTo } from "./live";
import * as workos from "@/lib/workos";
import { track } from "@/lib/analytics";
import { OAuthIcon } from "./oauth_icons";
import { Art } from "@/components/Art";

const OAUTH_LABELS: [OAuthProvider, string][] = [
  ["google", "Google"],
  ["azure", "Microsoft"],
  ["github", "GitHub"],
  ["linkedin_oidc", "LinkedIn"],
];

// One kind of member account: everyone starts on the feed (staff use the separate console).
const homeFor = () => "home";

export function AuthFlow({ route, go }: { route: string; go: (r: string) => void }) {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [step, setStep] = useState("email");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  // Only the providers this environment has enabled; undefined while loading, null if discovery fails.
  const [providers, setProviders] = useState<OAuthProvider[] | null>();
  const [passkey, setPasskey] = useState(false);
  useEffect(() => {
    if (workos.WORKOS_ENABLED) workos.passkeyEnabled().then(setPasskey);
  }, []);
  useEffect(() => {
    let live = true;
    (workos.WORKOS_ENABLED ? workos.enabledProviders() : enabledOAuthProviders()).then((p) => live && setProviders(p));
    return () => {
      live = false;
    };
  }, []);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  // Step/error/code reset per route via the key App puts on <AuthFlow>.
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  const join = route === "register";
  useEffect(() => {
    if (window.location.hash !== "#register/invite") rememberInvite("");
  }, [route]);
  const recovery = route === "forgot";
  const reset = route === "reset";
  const msg = (e: unknown) => (e as { message?: string })?.message || "";
  const requestCode = async () => {
    // WorkOS: one code flow for sign-in and sign-up (the account is created
    // on first verification, as with OAuth).
    if (workos.WORKOS_ENABLED) return workos.sendCode(email);
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: join ? { shouldCreateUser: true, data: { full_name: name.trim() } } : { shouldCreateUser: false },
    });
    if (otpError) throw otpError;
  };
  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address.");
      return;
    }
    if (join && !name.trim()) {
      setError("Enter your full name.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await requestCode();
      if (join) track("signup_started", { method: "email" });
      if (join)
        localStorage.setItem(
          "pending_registration",
          JSON.stringify({
            email: email.trim(),
            fullName: name.trim(),
            // One kind of member account: it can find work and hire.
            role: "ENGINEER",
          }),
        );
      setStep("code");
      setSeconds(30);
    } catch (e) {
      const m = msg(e).toLowerCase();
      setError(
        !join && (m.includes("signups not allowed") || m.includes("user not found"))
          ? "We couldn't find an account with that email. Check the address, or create an account."
          : msg(e) || extractErrorMessage(e, "Something went wrong. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  };
  const verify = async () => {
    setBusy(true);
    setError("");
    let signedInWith: string | null = null;
    try {
      let session: { access_token: string; refresh_token: string | null };
      if (workos.WORKOS_ENABLED) {
        session = await workos.verifyCode(email, code);
        signedInWith = session.access_token;
      } else {
        const { data, error: verifyError } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: code,
          type: "email",
        });
        if (verifyError || !data.session) throw verifyError || new Error("Verification failed");
        session = data.session;
      }
      let user = await fetchBackendUser(session);
      user = await applyPendingRegistration(session, user);
      login(session.access_token, user, session.refresh_token);
      go(join ? registrationRoute() : takeReturnTo(homeFor()));
    } catch (e) {
      // The API's own explanation (e.g. an account that uses another sign-in
      // method) beats axios's generic "Request failed with status code …".
      const server = extractErrorMessage(e, "");
      // The app refused this sign-in: don't leave a Supabase session behind.
      if (server && workos.WORKOS_ENABLED) void workos.signOut(signedInWith);
      else if (server) void supabase.auth.signOut({ scope: "local" }).catch(() => {});
      setError(
        server ||
          (/expired|invalid/i.test(msg(e))
            ? "That code is invalid or has expired. Request a new code."
            : msg(e) || "We couldn't verify that code. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  };
  const resend = async () => {
    setError("");
    setCode("");
    try {
      await requestCode();
      setSeconds(30);
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn't resend the code. Please try again."));
    }
  };
  const oauth = async (provider: OAuthProvider) => {
    setError("");
    // Keep the "Find work"/"Hire talent" choice for the account the provider creates.
    if (join) rememberOAuthSignUp("ENGINEER", name.trim());
    if (join) track("signup_started", { method: provider });
    if (workos.WORKOS_ENABLED) {
      try {
        window.location.assign(await workos.startOAuth(provider, `${window.location.origin}/auth/callback`));
      } catch {
        setError("That sign-in option isn't available right now. Use an email code instead.");
      }
      return;
    }
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (oauthError) setError("That sign-in option isn't available right now. Use an email code instead.");
  };

  const alternatives = passkey || providers == null || providers.length > 0;
  const button = "rap-auth-primary bg-brand text-white hover:bg-brand-hover disabled:opacity-50";
  return (
    <div className="rap-auth-page min-h-screen text-slate-900">
      <main>
        <section className="rap-auth-brand rap-auth-vivid">
          <a href="#main" className="rap-auth-logo">
            <Logo variant="primary" h={44} />
          </a>
          <h1>Find work and stay connected</h1>
          <Art name="auth" className="rap-auth-art" />
          <div className="rap-auth-features">
            {[
              ["users", "Meet professionals", "Join groups, share updates and find events.", "rose"],
              ["target", "Explore jobs", "Save roles and see how your skills match.", "blue"],
              ["board", "Work with your team", "Plan projects, share files and meet online.", "amber"],
            ].map(([icon, title, copy, cat]) => (
              <div key={title} className="flex items-start gap-4" data-cat={cat}>
                <span className="rap-auth-feature-ic rap-cat-tile" data-solid>
                  <Ic n={icon} />
                </span>
                <div>
                  <b>{title}</b>
                  <p className="mt-1 text-sm">{copy}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section>
          <div className="rap-auth-card">
            {reset ? (
              <>
                <h2>Passwords are no longer used</h2>
                <p className="mt-2 text-sm text-slate-500">
                  Sign in with a one-time code sent to your email. Your account and profile are unchanged.
                </p>
                <button type="button" className={button + " mt-6"} onClick={() => go("login")}>
                  Go to sign in
                </button>
              </>
            ) : step === "code" ? (
              <>
                <button
                  onClick={() => {
                    setStep("email");
                    setError("");
                  }}
                  className="text-sm text-link"
                >
                  ← Change email
                </button>
                <span className="mx-auto my-5 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-link">
                  <Ic n="mail" s={26} />
                </span>
                <h2>Check your email</h2>
                <p className="mt-2 text-sm text-slate-500">
                  Enter the code sent to <b className="text-slate-800">{email}</b>.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (code.length < 6 || code.length > 12) {
                      setError("Enter the complete code from your email (6–12 characters).");
                      return;
                    }
                    verify();
                  }}
                >
                  <label className="mt-5 block">
                    Sign-in code
                    <input
                      id="code"
                      aria-label="Sign-in code"
                      autoComplete="one-time-code"
                      maxLength={12}
                      value={code}
                      onChange={(e) => setCode(e.target.value.trim())}
                      className={inputCls + " mt-2 !text-xl tracking-widest"}
                    />
                  </label>
                  <button className={button + " mt-5"} disabled={busy}>
                    Verify and continue
                  </button>
                </form>
                <button
                  disabled={seconds > 0}
                  onClick={resend}
                  className="mt-4 w-full text-sm font-semibold text-link disabled:text-slate-400"
                >
                  {seconds > 0 ? "Resend code in " + seconds + "s" : "Resend code"}
                </button>
              </>
            ) : (
              <>
                {route === "login" && window.location.hash === "#login/deleted" &&
                  <p role="status">Your account has been deleted.</p>}
                {route === "login" && window.location.hash === "#login/ended" && (
                  <p role="status" className="rap-auth-ended">You were signed out. Sign in to go on where you were.</p>
                )}
                <h2>{join ? "Create your account" : recovery ? "Recover your account" : "Welcome back"}</h2>
                <p className="mt-2 text-sm text-slate-500">
                  {join
                    ? "One account to find work, freelance, hire and collaborate."
                    : recovery
                      ? "Enter the email you signed up with. We'll email you a one-time sign-in code, so you don't need a password. You can also check other options on the sign-in page."
                      : "Use your email to sign in without a password."}
                </p>
                <form
                  className="mt-5 space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send();
                  }}
                >
                  {join && (
                    <>
                      <label className="block">
                        Full name
                        <input
                          aria-label="Full name"
                          autoComplete="name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className={inputCls + " mt-2"}
                          placeholder="Your full name"
                        />
                      </label>
                    </>
                  )}
                  <label className="block">
                    Email address
                    <input
                      id="email"
                      aria-label="Email address"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className={inputCls + " mt-2"}
                    />
                  </label>
                  <button className={button} disabled={busy}>
                    {recovery
                      ? "Email me a sign-in code"
                      : join
                        ? "Email me a sign-up code"
                        : "Email me a sign-in code"}
                  </button>
                </form>
                {join && (
                  <p className="mt-3 text-center text-xs text-slate-500">
                    You choose whether your profile appears in the public directory. Change it any time in Settings &gt; Privacy.
                  </p>
                )}
                {!recovery && alternatives && (
                  <>
                    {providers === undefined && (
                      <p role="status" className="mt-4 text-sm">
                        Checking sign-in options…
                      </p>
                    )}
                    {providers === null && (
                      <p role="status" className="mt-4 text-sm">
                        We couldn’t check which options are available. You can try one or use email.
                      </p>
                    )}
                    <div className="rap-auth-divider">
                      <span />
                      or
                      <span />
                    </div>
                    <div className="mt-4">
                      <div className="rap-auth-providers">
                        {passkey && (
                          <button
                            type="button"
                            onClick={async () => {
                              setError("");
                              try {
                                window.location.assign(
                                  await workos.startPasskey(`${window.location.origin}/auth/callback`),
                                );
                              } catch {
                                setError("Passkey sign-in isn't available right now. Use an email code instead.");
                              }
                            }}
                            aria-label="Continue with a passkey"
                            className="rap-auth-provider"
                          >
                            <Ic n="lock" s={20} />
                            <span>Continue with a passkey</span>
                          </button>
                        )}
                        {OAUTH_LABELS.filter(([id]) => providers === null || providers?.includes(id)).map(
                          ([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => oauth(id)}
                              aria-label={`Continue with ${label}`}
                              className="rap-auth-provider"
                            >
                              <OAuthIcon provider={id} />
                              <span>Continue with {label}</span>
                            </button>
                          ),
                        )}
                      </div>
                    </div>
                  </>
                )}
                {!recovery && (
                  <>
                    <div className="mt-6 border-t border-slate-200 pt-5 text-center">
                      <button
                        onClick={() => go(join ? "login" : "register")}
                        className={join ? "rap-auth-switch" : "rap-auth-switch rap-auth-create"}
                      >
                        {join ? "Already a member? Sign in" : "Create new account"}
                      </button>
                    </div>
                  </>
                )}
                <button
                  className="mt-4 w-full text-sm text-slate-500"
                  onClick={() => go(recovery ? "login" : "forgot")}
                >
                  {recovery ? "Back to sign in" : "Having trouble signing in?"}
                </button>
              </>
            )}
            {error && (
              <p role="alert" className="rap-auth-error">
                <Ic n="flag" s={18} />
                <span>{error}</span>
              </p>
            )}
          </div>
          <div className="rap-auth-foot mt-3 flex flex-wrap justify-center gap-x-4 text-[13px]">
            {(
              [
                ["terms", "Terms"],
                ["privacy", "Privacy"],
                ["impressum", "Contact and legal notice"],
              ] as const
            ).map(([p, label]) => (
              <button key={p} onClick={() => go(p)} className="hover:underline">
                {label}
              </button>
            ))}
          </div>
          <p className="rap-auth-foot mt-1 text-center text-[13px]">Remote AI Platform</p>
        </section>
      </main>
    </div>
  );
}
