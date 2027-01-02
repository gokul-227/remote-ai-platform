import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { AccountPage, SwitchCard, Tiles } from "../account/parts";
import { FindGoogleContacts } from "../GoogleContacts";
import { MemberListSetting } from "../MemberListing";
import { ErrorState } from "../States";
import { WORKSPACE_APPS } from "../WorkspaceBar";
import { displayName, goRoute, isMember, needsName, safeHref, statusOf } from "../live";
import { BillingPanel } from "../rap_billing";
import { GithubConnect } from "../rap_collab";
import { Av, Btn, Ic, Modal, Notice, inputCls } from "../rap_kit";
import { useTheme, type ThemeChoice } from "../theme";
import { NotificationPreferences } from "./notifications";
import { visit } from "./shared";

/** Settings: the member, the look, and one tile for every other account screen. */
export function Settings({ initial }: { initial?: string } = {}) {
  const [tab] = useState(() =>
    typeof window !== "undefined" && window.location.hash.includes("github=")
      ? "Connected accounts"
      : initial || "Account",
  );
  const [notice, setNotice] = useState("");
  return (
    <>
      {tab === "Connected accounts" ? (
        <ConnectedApps onNotice={setNotice} />
      ) : tab === "Billing" ? (
        <AccountPage tone="orange" title="Your plan" sub="Everything is free during launch." art="salary">
          <div className="rap-ac-billing">
            <BillingPanel />
          </div>
        </AccountPage>
      ) : tab === "Notifications" ? (
        <NotificationPreferences />
      ) : tab === "Privacy" ? (
        <Privacy onNotice={setNotice} />
      ) : (
        <Account onNotice={setNotice} />
      )}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </>
  );
}

const THEMES: [ThemeChoice, string][] = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "Same as device"],
];

function Account({ onNotice }: { onNotice: (m: string) => void }) {
  const { user, updateUser } = useAuth();
  const [theme, setTheme] = useTheme();
  // The placeholder name ("Member") is not theirs: the field starts empty and ready to type in.
  const saved = user && !needsName(user) ? (user.full_name ?? "") : "";
  const [name, setName] = useState(saved);
  const [busy, setBusy] = useState(false);
  const changed = name.trim() !== saved.trim();
  const save = async () => {
    const next = name.trim();
    if (!next) return onNotice("Enter your full name.");
    setBusy(true);
    try {
      await api.patch("/auth/me", { full_name: next });
      updateUser({ full_name: next });
      onNotice("Your name is saved.");
    } catch (e) {
      onNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rap-gig rap-ac">
      <header className="rap-ac-hero rap-ac-me" data-tone="blue">
        <Av name={displayName(user)} s={132} src={safeHref(user?.avatar_url)} />
        <div>
          <h1>Settings</h1>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label htmlFor="ac-name">Your name</label>
            <div>
              <input
                id="ac-name"
                autoComplete="name"
                placeholder="First and last name"
                // Arriving from "Add name": the cursor is already in the field.
                autoFocus={!saved}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              {changed && <Btn disabled={busy}>{busy ? "Saving…" : "Save name"}</Btn>}
            </div>
          </form>
          <p>{user?.email}</p>
          <a href="#profile">Change photo and profile</a>
        </div>
      </header>
      <section aria-labelledby="ac-look">
        <h2 id="ac-look">How it looks</h2>
        <div role="radiogroup" aria-label="Theme" className="rap-ac-themes">
          {THEMES.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={theme === k} onClick={() => setTheme(k)}>
              <span data-look={k} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <b>
                {label}
                {theme === k && <Ic n="check" s={20} />}
              </b>
            </button>
          ))}
        </div>
      </section>
      <section aria-labelledby="ac-more">
        <h2 id="ac-more">Everything else</h2>
        <Tiles
          items={[
            ["notifysettings", "bell", "Notifications", "What reaches you, and when"],
            ["privacydata", "lock", "Privacy and data", "Who sees you"],
            ["security", "shield", "Security", "Sign-in and checks"],
            ["billing", "wallet", "Your plan", "Free during launch"],
            ["apps", "link", "Connected apps", "GitHub and more"],
            ["help", "question", "Help", "Answers and our team"],
          ]}
        />
      </section>
    </div>
  );
}

/** Connected apps: outside services linked to the account, then the apps built into Remote AI. */
function ConnectedApps({ onNotice }: { onNotice: (m: string) => void }) {
  return (
    <AccountPage tone="teal" title="Connected apps" sub="Bring your code. The rest is already here." art="work">
      <section aria-label="Outside services" className="rap-ac-card">
        <GithubConnect />
        <p>
          Public code works without connecting: <a href="#repos">browse GitHub</a> or{" "}
          <a href="#quality">review a pull request</a>.
        </p>
        <FindGoogleContacts onNotice={onNotice} />
      </section>
      <section aria-labelledby="ac-built">
        <h2 id="ac-built">Already yours</h2>
        <ul className="rap-ac-apps">
          {WORKSPACE_APPS.filter((a) => a.route !== "workspace").map((a) => (
            <li key={a.route}>
              <a href={`#${a.route}`}>
                <span className="rap-app-icon" data-app={a.tone} aria-hidden>
                  <Ic n={a.icon} s={30} />
                </span>
                {a.label}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </AccountPage>
  );
}

/** Privacy: every switch saves at once. */
function Privacy({ onNotice }: { onNotice: (m: string) => void }) {
  const { user } = useAuth();
  const member = isMember(user);
  // From /auth/me: no profile, so don't ask for one just to receive a 404 (A-13).
  const knownNoProfile = user?.has_professional_profile === false;
  const [prefs, setPrefs] = useState<{ open: boolean; pub: boolean } | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!member || knownNoProfile) return;
    api
      .get("/engineers/me")
      .then((r) => setPrefs({ open: r.data.is_open_to_work !== false, pub: r.data.is_public !== false }))
      // 404: no professional profile yet, so there is nothing to make public or private.
      // Anything else is a failure to load, not a missing profile.
      .catch((e) => (statusOf(e) === 404 ? setMissing(true) : setFailed(true)));
  }, [member, tries, knownNoProfile]);
  const noProfile = missing || knownNoProfile;
  const save = async (next: { open: boolean; pub: boolean }, done: string) => {
    const before = prefs;
    setPrefs(next);
    setBusy(true);
    try {
      await api.put("/engineers/me", { is_open_to_work: next.open, is_public: next.pub });
      onNotice(done);
    } catch (e) {
      setPrefs(before);
      onNotice(extractErrorMessage(e, "That didn't save. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  const download = async () => {
    try {
      const r = await api.get("/auth/me/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "remote-ai-platform-data.json";
      a.click();
      URL.revokeObjectURL(url);
      onNotice("Your data was downloaded.");
    } catch (e) {
      onNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  return (
    <AccountPage tone="violet" title="Privacy and data" sub="You decide who sees you." art="trust">
      <section aria-labelledby="ac-who">
        <h2 id="ac-who">Who sees you</h2>
        {member && noProfile && (
          <div className="rap-ci-note">
            <span>Create your professional profile to choose who sees it.</span>
            <Btn onClick={() => goRoute("onboarding")}>Create my profile</Btn>
          </div>
        )}
        {member && failed && (
          <ErrorState
            title="We couldn’t load your profile settings"
            onRetry={() => {
              setFailed(false);
              setTries((n) => n + 1);
            }}
          />
        )}
        {member && !noProfile && !failed && (
          <>
            <SwitchCard
              icon="briefcase"
              tone={2}
              title="Open to work"
              text="Hiring companies see that you’re looking."
              on={prefs && prefs.open}
              busy={busy}
              onChange={(open) =>
                void save(
                  { ...prefs!, open },
                  open ? "Saved. Companies see you’re open to work." : "Saved. Open to work is off.",
                )
              }
            />
            <SwitchCard
              icon="globe"
              tone={0}
              title="Show my profile publicly"
              text="Off: you leave search, matching and shared links. Companies you apply to still see you."
              on={prefs && prefs.pub}
              busy={busy}
              onChange={(pub) =>
                void save({ ...prefs!, pub }, pub ? "Saved. Your profile is public." : "Saved. Your profile is hidden.")
              }
            />
          </>
        )}
        <MemberListSetting />
      </section>
      <section aria-labelledby="ac-data">
        <h2 id="ac-data">Your data</h2>
        <div className="rap-ac-data">
          <button type="button" onClick={() => void download()}>
            <Ic n="download" s={30} />
            <b>Download my data</b>
            <span>A copy of everything stored about you</span>
          </button>
          {user?.role !== "ADMIN" && <DeleteAccount />}
        </div>
      </section>
    </AccountPage>
  );
}

function DeleteAccount() {
  const { logout } = useAuth();
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState("");
  const [delErr, setDelErr] = useState("");
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <button
        type="button"
        data-danger
        onClick={() => {
          setDelText("");
          setDelErr("");
          setDelOpen(true);
        }}
      >
        <Ic n="trash" s={30} />
        <b>Delete my account</b>
        <span>Everything goes. This can’t be undone.</span>
      </button>
      <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Delete your account?">
        <p className="text-sm text-slate-600">
          This permanently deletes your account, profile, resume, applications, posts and messages you sent. It can’t be
          undone.
        </p>
        <label className="mt-4 block text-sm font-semibold">
          Type DELETE to confirm
          <input className={inputCls + " mt-2"} value={delText} onChange={(e) => setDelText(e.target.value)} />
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
  );
}
