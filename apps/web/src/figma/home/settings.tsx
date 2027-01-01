import { MemberListSetting } from "../MemberListing";
import { useEffect, useState } from "react";
import { ErrorState } from "../States";
import { GithubConnect } from "../rap_collab";
import { FindGoogleContacts } from "../GoogleContacts";
import { WORKSPACE_APPS } from "../WorkspaceBar";
import { BillingPanel } from "../rap_billing";
import api, { extractErrorMessage } from "@/lib/api";
import { goRoute, isMember, statusOf } from "../live";
import { useAuth } from "@/lib/auth";
import { useTheme, type ThemeChoice } from "../theme";
import { Ic, Btn, Card, Modal, cx, Field, inputCls } from "../rap_kit";
import { visit, Page } from "./shared";
import { NotificationPreferences } from "./notifications";

function AppearancePanel() {
  const [theme, setTheme] = useTheme();
  const opts: [ThemeChoice, string, string][] = [
    ["light", "Light", "White surfaces and dark text."],
    ["dark", "Dark", "Dark surfaces that are easier on the eyes at night."],
    ["system", "Device default", "Follow your device's light or dark setting."],
  ];
  return (
    <>
      <h2>Appearance</h2>
      <p className="mt-1 text-sm text-slate-500">Saved in this browser.</p>
      <div role="radiogroup" aria-label="Theme" className="mt-4 grid gap-3 sm:grid-cols-3">
        {opts.map(([k, l, d]) => (
          <button
            key={k}
            role="radio"
            aria-checked={theme === k}
            onClick={() => setTheme(k)}
            className={cx(
              "rounded-xl border-2 p-4 text-left",
              theme === k ? "border-brand bg-brand-soft" : "border-slate-200 hover:bg-slate-50",
            )}
          >
            <span
              className={cx(
                "mb-3 block h-12 rounded-lg border border-slate-200",
                k === "dark"
                  ? "bg-[#252728]"
                  : k === "light"
                    ? "bg-[#ffffff]"
                    : "bg-[linear-gradient(90deg,#ffffff_50%,#252728_50%)]",
              )}
              aria-hidden
            />
            <b className="block">
              {l}
              {theme === k && <span aria-hidden="true"> ✓</span>}
            </b>
            <span className="text-sm text-slate-500">{d}</span>
          </button>
        ))}
      </div>
    </>
  );
}

// Settings search (inventory gap 13): each section with the words people look for.
const SETTINGS_TITLES: Record<string, [title: string, sub: string]> = {
  Account: ["Account settings", "Your name, sign-in email and appearance"],
  Notifications: ["Notification settings", "Choose what reaches you, and how often"],
  Privacy: ["Privacy & data", "Who can see your profile, and your copy of your data"],
  Billing: ["Billing & plans", "Your plan and what each plan includes"],
  "Connected accounts": ["Connected apps", "Services linked to your account"],
};
/** Connected apps: outside services linked to the account, then the apps built into Remote AI. */
function ConnectedApps({ onNotice }: { onNotice: (m: string) => void }) {
  return (
    <div className="rap-connected">
      <h2>Outside services</h2>
      <GithubConnect />
      <p className="rap-connected-note">
        Public repositories work without signing in: <a href="#repos">browse GitHub</a> or{" "}
        <a href="#quality">review a pull request</a>.
      </p>
      <FindGoogleContacts onNotice={onNotice} />
      <h2>Built into Remote AI</h2>
      <p className="rap-connected-note">These apps come with your account. Nothing to connect.</p>
      <ul className="rap-connected-apps">
        {WORKSPACE_APPS.filter((a) => a.route !== "workspace").map((a) => (
          <li key={a.route}>
            <a href={`#${a.route}`}>
              <span className="rap-app-icon" data-app={a.tone} aria-hidden>
                <Ic n={a.icon} s={20} />
              </span>
              {a.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Settings({ initial }: { initial?: string } = {}) {
  /* Live: /auth/me, /engineers/me (open to work), /auth/logout-all */ const { user, updateUser, logout } = useAuth();
  const [tab] = useState(() =>
    typeof window !== "undefined" && window.location.hash.includes("github=")
      ? "Connected accounts"
      : initial || "Account",
  );
  const [name, setName] = useState(user?.full_name || "");
  const [open, setOpen] = useState<boolean | null>(null);
  const [pub, setPub] = useState<boolean | null>(null);
  const [missingProfile, setNoProfile] = useState(false);
  // From /auth/me: no profile, so don't ask for one just to receive a 404 (A-13).
  const knownNoProfile = user?.has_professional_profile === false;
  const noProfile = missingProfile || knownNoProfile;
  const [profileFailed, setProfileFailed] = useState(false);
  const [profileTry, setProfileTry] = useState(0);
  const [delErr, setDelErr] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState("");
  const [notice, setNotice] = useState("");
  const eng = isMember(user);
  useEffect(() => {
    if (!eng) return;
    if (knownNoProfile) return;
    api
      .get("/engineers/me")
      .then((r) => {
        setOpen(r.data.is_open_to_work !== false);
        setPub(r.data.is_public !== false);
      })
      // 404: no professional profile yet, so there is nothing to make public or private.
      // Anything else is a failure to load, not a missing profile.
      .catch((e) => (statusOf(e) === 404 ? setNoProfile(true) : setProfileFailed(true)));
  }, [eng, profileTry, knownNoProfile]);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setNotice("");
    try {
      await fn();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  return (
    <Page art="account" title={SETTINGS_TITLES[tab][0]} sub={SETTINGS_TITLES[tab][1]} w="max-w-[880px]">
      {/* One navigation per page (D-30): the Account rail opens each settings screen, so the page shows
          only the panel for its route instead of repeating the categories. */}
      <div className="rap-fb-settings">
        <section aria-label={`${tab} settings`} className="rap-settings-panel min-w-0">
          <Card>
            {tab === "Connected accounts" ? (
              <ConnectedApps onNotice={setNotice} />
            ) : tab === "Billing" ? (
              <BillingPanel />
            ) : tab === "Notifications" ? (
              <NotificationPreferences />
            ) : tab === "Account" ? (
              <>
                <h2>Account details</h2>
                <Field label="Full name">
                  <input className={inputCls + " mt-3"} value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <p className="my-4 text-sm text-slate-500">
                  Signed in as <b>{user?.email}</b>. Your email is managed by your sign-in provider.
                </p>
                <Btn
                  onClick={() => {
                    if (!name.trim()) {
                      setNotice("Enter your full name.");
                      return;
                    }
                    run(async () => {
                      await api.patch("/auth/me", { full_name: name.trim() });
                      updateUser({ full_name: name.trim() });
                    }, "Account changes saved.");
                  }}
                >
                  Save changes
                </Btn>
                {/* Appearance has no screen of its own; it belongs with the account. */}
                <div className="mt-8 border-t border-slate-100 pt-6">
                  <AppearancePanel />
                </div>
              </>
            ) : tab === "Privacy" ? (
              <>
                <h2>Profile visibility</h2>
                {eng ? (
                  <label className="mt-5 flex items-start gap-3 border-t border-slate-100 pt-4">
                    <input
                      type="checkbox"
                      checked={!!open}
                      disabled={open === null}
                      onChange={(e) => setOpen(e.target.checked)}
                    />
                    <span>
                      <b>Open to work</b>
                      <p className="mt-1 text-sm font-normal text-slate-500">
                        Let hiring companies know you are exploring opportunities.
                      </p>
                    </span>
                  </label>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">
                    Your company profile is public so professionals can learn about your team.
                  </p>
                )}
                {eng && (
                  <label className="mt-4 flex items-start gap-3 border-t border-slate-100 pt-4">
                    <input
                      type="checkbox"
                      checked={!!pub}
                      disabled={pub === null}
                      onChange={(e) => setPub(e.target.checked)}
                    />
                    <span>
                      <b>Show my profile publicly</b>
                      <p className="mt-1 text-sm font-normal text-slate-500">
                        When off, your profile is hidden from the directory, search, candidate matching and shared
                        links. Organisations you apply to can still see it, and the member list shows only your name and
                        photo.
                      </p>
                    </span>
                  </label>
                )}
                <MemberListSetting />
                {eng && noProfile && (
                  <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm">
                    <p>Create your professional profile to choose whether it’s public and open to work.</p>
                    <Btn sm c="mt-3" onClick={() => goRoute("onboarding")}>
                      Create my profile
                    </Btn>
                  </div>
                )}
                {eng && profileFailed && (
                  <ErrorState
                    title="We couldn’t load your profile settings"
                    onRetry={() => {
                      setProfileFailed(false);
                      setProfileTry((n) => n + 1);
                    }}
                  />
                )}
                {eng && !noProfile && !profileFailed && (
                  <Btn
                    c="mt-5"
                    onClick={() => {
                      /* Never save before the current values load: that would hide the profile. */ if (
                        open === null ||
                        pub === null
                      )
                        return;
                      run(
                        () => api.put("/engineers/me", { is_open_to_work: open, is_public: pub }),
                        "Privacy preferences saved.",
                      );
                    }}
                  >
                    {open === null || pub === null ? "Loading…" : "Save preferences"}
                  </Btn>
                )}
                <div className="mt-8 border-t border-slate-100 pt-5">
                  <h2>Your data</h2>
                  <p className="mt-2 text-sm text-slate-500">
                    Download a copy of everything stored about you, or delete your account.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Btn
                      v="outline"
                      onClick={() =>
                        run(async () => {
                          const r = await api.get("/auth/me/export");
                          const url = URL.createObjectURL(
                            new Blob([JSON.stringify(r.data, null, 2)], { type: "application/json" }),
                          );
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = "remote-ai-platform-data.json";
                          a.click();
                          URL.revokeObjectURL(url);
                        }, "Your data was downloaded.")
                      }
                    >
                      Download my data
                    </Btn>
                  </div>
                </div>
                {user?.role !== "ADMIN" && (
                  <div className="rap-danger-card mt-6">
                    <h3>Delete account</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Permanently delete your account and everything in it. This can’t be undone.
                    </p>
                    <Btn
                      v="danger"
                      c="mt-3"
                      onClick={() => {
                        setDelText("");
                        setDelErr("");
                        setDelOpen(true);
                      }}
                    >
                      Delete my account
                    </Btn>
                  </div>
                )}
                <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Delete your account?">
                  <p className="text-sm text-slate-600">
                    This permanently deletes your account, profile, resume, applications, posts and messages you sent.
                    It can’t be undone.
                  </p>
                  <label className="mt-4 block text-sm font-semibold">
                    Type DELETE to confirm
                    <input
                      className={inputCls + " mt-2"}
                      value={delText}
                      onChange={(e) => setDelText(e.target.value)}
                    />
                  </label>
                  {delErr && (
                    <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                      {delErr}
                    </p>
                  )}
                  <div className="mt-5 flex flex-wrap justify-end gap-2">
                    <Btn v="gray" onClick={() => setDelOpen(false)}>
                      Cancel
                    </Btn>
                    <Btn
                      v="danger"
                      disabled={delText !== "DELETE" || deleting}
                      onClick={async () => {
                        if (delText !== "DELETE" || deleting) return;
                        setDelErr("");
                        setDeleting(true);
                        try {
                          await api.delete("/auth/me", { data: { confirm: "DELETE" } });
                        } catch (e) {
                          // Shown in the dialog: e.g. signed contracts or payments must be settled first.
                          setDelErr(extractErrorMessage(e, "Your account could not be deleted. Please try again."));
                          setDeleting(false);
                          return;
                        }
                        setDelOpen(false);
                        // End the sign-in on every device, not just this one.
                        await logout({ everywhere: true }).catch(() => {});
                        visit("login/deleted");
                      }}
                    >
                      {deleting ? "Deleting…" : delText === "DELETE" ? "Delete my account" : "Type DELETE to continue"}
                    </Btn>
                  </div>
                </Modal>
              </>
            ) : (
              <>
                <h2>Sign-in & security</h2>
                <p className="my-4 text-slate-500">Sign in with an email code or your connected identity provider.</p>
                <div className="flex flex-wrap gap-2">
                  <Btn v="outline" onClick={() => visit("forgot")}>
                    Account recovery
                  </Btn>
                  <Btn
                    v="gray"
                    onClick={() =>
                      run(async () => {
                        await api.post("/auth/logout-all");
                        await logout({ everywhere: true });
                        visit("login");
                      }, "Signed out of all sessions.")
                    }
                  >
                    Sign out all sessions
                  </Btn>
                </div>
              </>
            )}
            {notice && (
              <p role="status" className="mt-5 rounded-lg bg-brand-soft p-3 text-sm text-link">
                {notice}
              </p>
            )}
          </Card>
        </section>
      </div>
    </Page>
  );
}
