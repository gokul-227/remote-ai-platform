import { useEffect, useRef, useState, type ReactNode } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { resumeParseMessage, waitForResumeParse } from "@/lib/resumeParse";
import { displayName, goRoute, isMember, needsName, safeHref, statusOf, timeAgo, uniqueSkills, useApi } from "./live";
import { Av, Btn, Field, Ic, Modal, Notice, Stars, inputCls } from "./rap_kit";
import { MyAnalyticsCard, useTrackView } from "./Analytics";
import { GuestNetwork, joined, message, useConnections, type MemberCard } from "./People";
import { ProfileHistory } from "./ProfileHistory";
import { ProfileImageControl } from "./ProfileImages";
import { ProfileSection } from "./ProfileSection";
import { ReviewTrustNote } from "./review_trust_note";
import { Endorsements } from "./rap_collab";
import { UpgradeLink } from "./rap_billing";
import { ShareButtons } from "./ShareButtons";
import { SkillsField, withTyped } from "./SkillsField";
import { EmptyState, ErrorState, LoadingState } from "./States";

/** A profile: who someone is and what you can do next, then the proof. Your own page is the same page, editable. */
type Row = Record<string, string | number | boolean | string[] | null>;
type Person = {
  id: string;
  user_id: string;
  full_name?: string | null;
  headline?: string | null;
  primary_role?: string | null;
  location?: string | null;
  bio?: string | null;
  skills?: string[];
  experience?: Row[];
  education?: Row[];
  projects?: Row[];
  languages?: string[];
  years_of_experience?: number | null;
  hourly_rate?: number | null;
  availability?: string | null;
  remote_preference?: string | null;
  timezone?: string | null;
  github_url?: string | null;
  linkedin_url?: string | null;
  portfolio_url?: string | null;
  is_verified?: boolean;
  is_public?: boolean;
  is_open_to_work?: boolean;
  cover_url?: string | null;
  avatar_url?: string | null;
  connection_count?: number | null;
  resume_url?: string | null;
  ai_summary?: string | null;
  missing_skills?: string[];
};
type Review = {
  id: string;
  rating: number;
  comment?: string;
  reviewer?: { full_name?: string };
  counts_toward_trust?: boolean;
};
type Post = { id: string; author_id: string; company_id?: string; content: string; created_at: string };
type Trust = { overall_score: number; review_count?: number; rating_avg: number };

const arr = <T,>(x: T[] | undefined | null): T[] => (Array.isArray(x) ? x : []);

function Hero({
  name,
  headline,
  facts,
  cover,
  photo,
  badges,
  tools,
  photoTools,
  children,
}: {
  name: string;
  headline: string;
  facts: (string | null | undefined | false)[];
  cover?: string | null;
  photo?: string | null;
  badges?: ReactNode;
  tools?: ReactNode;
  photoTools?: ReactNode;
  children?: ReactNode;
}) {
  const src = safeHref(cover);
  const [broken, setBroken] = useState<string>();
  return (
    <section className="rap-pf-hero" aria-label={name}>
      <div className="rap-pf-cover">
        {src && src !== broken && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" onError={() => setBroken(src)} />
        )}
        {tools}
      </div>
      <div className="rap-pf-who">
        <div className="rap-pf-photo" id="profile-photo">
          <Av name={name} s={136} src={safeHref(photo)} />
          {photoTools}
        </div>
        <div className="rap-pf-id">
          <h1>{name}</h1>
          <p>{headline}</p>
          <small>{facts.filter(Boolean).join(" · ")}</small>
          {badges && <div className="rap-pf-badges">{badges}</div>}
        </div>
        <div className="rap-pf-act">{children}</div>
      </div>
    </section>
  );
}

const Badge = ({ kind, children }: { kind: "good" | "blue" | "quiet"; children: ReactNode }) => (
  <b data-kind={kind}>{children}</b>
);

function Reviews({ q, mine }: { q: ReturnType<typeof useApi<Review[]>>; mine?: boolean }) {
  const rows = arr(q.data);
  if (q.error && statusOf(q.error) !== 404)
    return <ErrorState title="We couldn’t load the reviews." onRetry={q.reload} />;
  if (!rows.length) return null;
  return (
    <ProfileSection title="Reviews">
      <ol className="rap-pf-rows">
        {rows.map((r) => (
          <li key={r.id}>
            <Av name={displayName(r.reviewer)} s={52} />
            <div>
              <h3>{displayName(r.reviewer)}</h3>
              <Stars v={r.rating} />
              {r.comment && <p className="rap-pf-text">{r.comment}</p>}
              <ReviewTrustNote review={r} />
            </div>
          </li>
        ))}
      </ol>
      {mine && <p className="rap-pf-note">From people you delivered work for.</p>}
    </ProfileSection>
  );
}

/** Posts this person wrote, as far as they are in your recent feed. */
function Posts({ id, mine }: { id: string; mine?: boolean }) {
  const feed = useApi<{ posts: Post[] }>("/social/feed", { page: 1, page_size: 20 });
  const posts = arr(feed.data?.posts).filter((p) => p.author_id === id && !p.company_id);
  if (!posts.length)
    return mine && !feed.loading ? (
      <ProfileSection
        title="Posts"
        add="Write a post"
        empty="Share what you are working on with your connections."
        edit={() => goRoute("feed")}
      />
    ) : null;
  return (
    <ProfileSection title="Posts">
      <div className="rap-pf-posts">
        {posts.slice(0, 4).map((p) => (
          <article key={p.id}>
            <p>{p.content}</p>
            <small>{timeAgo(p.created_at)}</small>
          </article>
        ))}
      </div>
    </ProfileSection>
  );
}

const Links = ({ p }: { p: Person }) => {
  const rows = (
    [
      ["Portfolio", p.portfolio_url],
      ["GitHub", p.github_url],
      ["LinkedIn", p.linkedin_url],
    ] as const
  ).filter(([, u]) => safeHref(u));
  if (!rows.length) return null;
  return (
    <div className="rap-pf-links">
      {rows.map(([label, u]) => (
        <a key={label} href={safeHref(u)} target="_blank" rel="noopener noreferrer">
          <Ic n="link" s={17} /> {label}
        </a>
      ))}
    </div>
  );
};

/** How this person works: one line per fact, nothing for what is unknown. */
function Facts({ p }: { p: Person }) {
  const rows = (
    [
      ["clock", "Available", p.availability],
      ["home", "Works", p.remote_preference],
      ["globe", "Time zone", p.timezone?.replace(/_/g, " ")],
      ["dollar", "Rate", p.hourly_rate != null ? `$${p.hourly_rate}/hr` : null],
      ["chat", "Languages", arr(p.languages).join(", ")],
    ] as const
  ).filter(([, , v]) => v);
  return (
    <>
      {rows.length > 0 && (
        <dl className="rap-pf-facts">
          {rows.map(([icon, label, v]) => (
            <div key={label}>
              <dt>
                <Ic n={icon} s={20} /> {label}
              </dt>
              <dd>{String(v).charAt(0).toUpperCase() + String(v).slice(1)}</dd>
            </div>
          ))}
        </dl>
      )}
      <Links p={p} />
    </>
  );
}
const hasFacts = (p: Person) =>
  !!(p.availability || p.remote_preference || p.timezone || p.hourly_rate != null || arr(p.languages).length) ||
  [p.portfolio_url, p.github_url, p.linkedin_url].some((u) => safeHref(u));

const connectionsLabel = (n?: number | null) =>
  !n ? null : n >= 500 ? "500+ connections" : `${n} ${n === 1 ? "connection" : "connections"}`;

function ShareProfile({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title="Share profile">
      <ShareButtons
        url={`${window.location.origin}/people/${id}`}
        title={`${name} on Remote AI Platform`}
        label="Share profile"
      />
    </Modal>
  );
}

/* ---------------- Your own profile ---------------- */

type Draft = { headline: string; primary_role: string; location: string; years: string; rate: string } & Record<
  "portfolio_url" | "github_url" | "linkedin_url",
  string
>;

export function Profile() {
  const { user, updateUser } = useAuth();
  const q = useApi<Person>(isMember(user) ? "/engineers/me" : null);
  const conns = useConnections();
  const reviews = useApi<Review[]>(user ? `/trust/reviews/${user.id}` : null);
  const ai = useApi<{
    calls_used_this_week: number;
    weekly_call_allowance: number | null;
    pack_tokens_remaining: number;
  }>(user ? "/auth/me/ai-usage" : null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState<"" | "intro" | "about" | "skills" | "share">("");
  const [f, setF] = useState<Draft | null>(null);
  const [bio, setBio] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const cv = useRef<HTMLInputElement>(null);
  const p = q.data;

  if (!user) return <GuestNetwork />;
  if (q.loading && !p) return <LoadingState text="Loading your profile…" />;
  if (!p && q.error && statusOf(q.error) !== 404)
    return <ErrorState title="We couldn’t load your profile." onRetry={q.reload} />;
  const name = p?.full_name || (needsName(user) ? "Your name" : user.full_name) || "Your name";
  if (!p)
    return (
      <div className="rap-pf">
        <Hero name={name} headline="Show what you do. It takes about two minutes." facts={[]} photo={user.avatar_url}>
          <Btn onClick={() => goRoute("onboarding")}>Build my profile</Btn>
          <Btn v="gray" icon="upload" onClick={() => goRoute("onboarding/resume")}>
            Start from my CV
          </Btn>
        </Hero>
      </div>
    );

  /** Saves, says what happened, and closes the editor only when it worked. */
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    if (busy) return;
    setBusy(key);
    setNotice("");
    try {
      await fn();
      setOpen("");
      q.reload();
      setNotice(ok);
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    } finally {
      setBusy("");
    }
  };
  const put = (body: Record<string, unknown>) => api.put("/engineers/me", body);
  const editIntro = () => {
    setF({
      headline: p.headline ?? "",
      primary_role: p.primary_role ?? "",
      location: p.location ?? "",
      years: p.years_of_experience ? String(p.years_of_experience) : "",
      rate: p.hourly_rate != null ? String(p.hourly_rate) : "",
      portfolio_url: p.portfolio_url ?? "",
      github_url: p.github_url ?? "",
      linkedin_url: p.linkedin_url ?? "",
    });
    setOpen("intro");
  };
  const editAbout = () => {
    setBio(p.bio ?? "");
    setOpen("about");
  };
  const editSkills = () => {
    setSkills(uniqueSkills(p.skills));
    setTyped("");
    setOpen("skills");
  };
  const upload = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    setBusy("cv");
    setNotice("");
    try {
      const up = await api.post("/engineers/me/resume", form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 90_000,
      });
      // A-07: the AI reading runs on the worker; wait for it, then show what happened.
      if (up.data?.ai_parse_status === "processing") {
        setNotice(resumeParseMessage("processing"));
        const { status } = await waitForResumeParse();
        setNotice(resumeParseMessage(status));
      } else setNotice(up.data?.message || resumeParseMessage(up.data?.ai_parse_status));
      q.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    } finally {
      setBusy("");
    }
  };
  const review = () =>
    run(
      "ai",
      async () => {
        try {
          await api.post("/engineers/me/ai-enhance");
        } finally {
          ai.reload();
        }
      },
      "AI review updated",
    );
  const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)?.click();
  const mySkills = uniqueSkills(p.skills);
  const steps: [done: boolean, label: string, run: () => void][] = [
    [!!p.avatar_url, "Add a photo", () => click("#profile-photo button")],
    [!!p.headline, "Say what you do", editIntro],
    [!!p.bio, "Tell your story in a few lines", editAbout],
    [mySkills.length >= 5, "List five skills", editSkills],
    [!!p.experience?.length, "Add your latest role", () => click("#profile-experience button")],
    [!!p.projects?.length, "Show one project", () => click("#profile-projects button")],
    [!!p.resume_url, "Add your CV", () => click("#profile-cv button")],
  ];
  const todo = steps.filter(([done]) => !done);
  const done = steps.length - todo.length;
  const allowance = ai.data?.weekly_call_allowance;
  const suggested = arr(p.missing_skills).filter((s) => !mySkills.some((k) => k.toLowerCase() === s.toLowerCase()));
  const changed = (m: string) => {
    setNotice(m);
    q.reload();
    // The top bar shows the same photo: take the new address at once.
    api
      .get<{ avatar_url?: string }>("/auth/me")
      .then((r) => updateUser({ avatar_url: r.data.avatar_url ?? undefined }))
      .catch(() => {});
  };
  const field = (k: keyof Draft, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label}>
      <input
        className={inputCls}
        value={f?.[k] ?? ""}
        onChange={(e) => f && setF({ ...f, [k]: e.target.value })}
        {...extra}
      />
    </Field>
  );
  return (
    <div className="rap-pf">
      <Hero
        name={name}
        headline={p.headline || "Add what you do"}
        facts={[
          p.location,
          p.years_of_experience ? `${p.years_of_experience} years` : null,
          conns.data ? connectionsLabel(conns.accepted.length) : null,
        ]}
        cover={p.cover_url}
        photo={p.avatar_url}
        tools={
          p.is_public !== false && (
            <ProfileImageControl kind="cover" hasImage={!!p.cover_url} className="rap-pf-tool" onChanged={changed} />
          )
        }
        photoTools={
          <ProfileImageControl
            kind="photo"
            hasImage={!!p.avatar_url}
            className="rap-pf-phototool"
            onChanged={changed}
          />
        }
        badges={
          <>
            {p.is_verified && <Badge kind="blue">Verified</Badge>}
            {p.is_open_to_work && <Badge kind="good">Open to work</Badge>}
            {p.is_public === false && <Badge kind="quiet">Only you see this page</Badge>}
          </>
        }
      >
        <Btn icon="edit" onClick={editIntro}>
          Edit profile
        </Btn>
        {p.is_public === false ? (
          <Btn
            v="soft"
            icon="eye"
            disabled={!!busy}
            onClick={() => run("public", () => put({ is_public: true }), "Your profile is public now")}
          >
            Make it public
          </Btn>
        ) : (
          <>
            <Btn v="gray" icon="eye" onClick={() => goRoute(`engineer/${encodeURIComponent(p.id)}`)}>
              See as others
            </Btn>
            <Btn v="gray" icon="send" onClick={() => setOpen("share")}>
              Share
            </Btn>
          </>
        )}
      </Hero>

      <div className="rap-pf-columns">
        <main>
          {todo.length > 0 && (
            <section className="rap-pf-next" aria-label="Next steps for your profile">
              <div
                className="rap-pf-ring"
                style={{ "--done": `${(done / steps.length) * 100}%` } as React.CSSProperties}
              >
                <b>
                  {done}/{steps.length}
                </b>
              </div>
              <div>
                <h2>{done > 4 ? "Almost there" : "Get found for the right work"}</h2>
                <div>
                  {todo.slice(0, 3).map(([, label, go]) => (
                    <button key={label} type="button" onClick={go}>
                      <Ic n="plus" s={18} /> {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}
          <ProfileSection
            title="About"
            edit={editAbout}
            add="Write about yourself"
            empty={p.bio ? undefined : "A few lines on your background and what you want next."}
          >
            <p className="rap-pf-text">{p.bio}</p>
          </ProfileSection>
          <ProfileSection
            title="Skills"
            edit={editSkills}
            empty={mySkills.length ? undefined : "People and jobs find you by your skills."}
          >
            <Endorsements userId={p.user_id} canEndorse={false} skills={mySkills} />
          </ProfileSection>
          <ProfileHistory section="experience" rows={arr(p.experience)} reload={q.reload} />
          <ProfileHistory section="projects" rows={arr(p.projects)} reload={q.reload} />
          <ProfileHistory section="education" rows={arr(p.education)} reload={q.reload} />
          <Reviews q={reviews} mine />
          <Posts id={user.id} mine />
        </main>
        <aside aria-label="Private to you">
          <section className="rap-pf-box">
            <label className="rap-pf-switch">
              <span>
                <strong>Open to work</strong>
                {p.is_open_to_work
                  ? "Hiring teams can find and contact you."
                  : "Hiring teams do not see you in their search."}
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={p.is_open_to_work === true}
                disabled={!!busy}
                onChange={(e) =>
                  run(
                    "open",
                    () => put({ is_open_to_work: e.target.checked }),
                    e.target.checked ? "You’re now open to work" : "Open to work turned off",
                  )
                }
              />
            </label>
            <Facts p={p} />
            <Btn full v="soft" onClick={() => goRoute("onboarding")}>
              Change work preferences
            </Btn>
          </section>
          <section className="rap-pf-box" id="profile-cv" aria-label="Your CV">
            <h2>Your CV</h2>
            <input
              ref={cv}
              type="file"
              accept=".pdf,.docx"
              aria-label="CV file"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(file);
                e.target.value = "";
              }}
            />
            {safeHref(p.resume_url) && (
              <a className="rap-pf-cv" href={safeHref(p.resume_url)} target="_blank" rel="noopener noreferrer">
                <Ic n="file" s={24} /> Open my CV
              </a>
            )}
            <Btn full v="soft" icon="upload" disabled={!!busy} onClick={() => cv.current?.click()}>
              {busy === "cv" ? "Reading your CV…" : p.resume_url ? "Replace" : "Upload PDF or Word"}
            </Btn>
          </section>
          <section className="rap-pf-box rap-pf-ai" aria-label="AI review">
            <h2>
              <Ic n="spark" s={22} /> AI review
            </h2>
            <p>{p.ai_summary || "See how hiring teams may read your profile, and what to add."}</p>
            {suggested.length > 0 && (
              <div>
                {suggested.slice(0, 6).map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={!!busy}
                    aria-label={`Add ${s} to my skills`}
                    onClick={() => run("skill", () => put({ skills: [...mySkills, s] }), `${s} added to your skills`)}
                  >
                    <Ic n="plus" s={14} /> {s}
                  </button>
                ))}
              </div>
            )}
            <Btn full disabled={!!busy} onClick={review}>
              {busy === "ai" ? "Reviewing…" : p.ai_summary ? "Review again" : "Review my profile"}
            </Btn>
            {ai.data && allowance != null && (
              <small data-testid="ai-calls-left">
                {ai.data.calls_used_this_week} of {allowance} AI requests used this week
                {ai.data.pack_tokens_remaining > 0 &&
                  ` · ${ai.data.pack_tokens_remaining.toLocaleString()} AI credit tokens left`}
                {ai.data.calls_used_this_week >= allowance && (
                  <>
                    {" · "}
                    <UpgradeLink text="Upgrade to Plus" plan="launch_plus_monthly" />
                  </>
                )}
              </small>
            )}
          </section>
          <MyAnalyticsCard focus="profile" />
        </aside>
      </div>

      <Modal open={open === "intro"} onClose={() => setOpen("")} title="Edit profile">
        <form
          className="rap-pf-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!f) return;
            const text = (v: string) => v.trim() || null;
            void run(
              "save",
              () =>
                put({
                  headline: text(f.headline),
                  primary_role: text(f.primary_role),
                  location: text(f.location),
                  years_of_experience: f.years === "" ? null : Number(f.years),
                  hourly_rate: f.rate === "" ? null : Number(f.rate),
                  portfolio_url: text(f.portfolio_url),
                  github_url: text(f.github_url),
                  linkedin_url: text(f.linkedin_url),
                }),
              "Profile updated",
            );
          }}
        >
          {field("headline", "What you do", { maxLength: 255, placeholder: "Brand designer for small teams" })}
          <div className="rap-pf-two">
            {field("primary_role", "Role")}
            {field("location", "Where you live")}
            {field("years", "Years of experience", { type: "number", min: 0, max: 50 })}
            {field("rate", "Hourly rate (USD)", { type: "number", min: 0, step: "any" })}
          </div>
          {field("portfolio_url", "Portfolio", { type: "url", placeholder: "https://" })}
          <div className="rap-pf-two">
            {field("linkedin_url", "LinkedIn", { type: "url", placeholder: "https://" })}
            {field("github_url", "GitHub", { type: "url", placeholder: "https://" })}
          </div>
          <footer>
            <Btn type="button" v="gray" onClick={() => setOpen("")}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={!!busy}>
              {busy === "save" ? "Saving…" : "Save"}
            </Btn>
          </footer>
        </form>
      </Modal>
      <Modal open={open === "about"} onClose={() => setOpen("")} title="About you">
        <form
          className="rap-pf-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run("save", () => put({ bio: bio.trim() || null }), "Profile updated");
          }}
        >
          <Field label="What should people know about you?">
            <textarea
              className={inputCls}
              rows={8}
              maxLength={10000}
              value={bio}
              placeholder="What you are good at, what you have done, what you want to do next."
              onChange={(e) => setBio(e.target.value)}
            />
          </Field>
          <footer>
            <Btn type="button" v="gray" onClick={() => setOpen("")}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={!!busy}>
              Save
            </Btn>
          </footer>
        </form>
      </Modal>
      <Modal open={open === "skills"} onClose={() => setOpen("")} title="Your skills">
        <form
          className="rap-pf-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run("save", () => put({ skills: withTyped(skills, typed) }), "Skills updated");
          }}
        >
          <SkillsField
            id="profile-skills"
            label="What should people find you for?"
            inputLabel="Add a skill"
            skills={skills}
            onSkills={setSkills}
            text={typed}
            onText={setTyped}
          />
          <footer>
            <Btn type="button" v="gray" onClick={() => setOpen("")}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={!!busy}>
              Save
            </Btn>
          </footer>
        </form>
      </Modal>
      {open === "share" && <ShareProfile id={p.id} name={name} onClose={() => setOpen("")} />}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

/* ---------------- Someone else ---------------- */

function More({ items }: { items: [label: string, icon: string, run: () => void][] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Closes on an outside click or Escape; Escape returns focus to its button.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (!items.length) return null;
  return (
    <div className="rap-pf-more" ref={box}>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        More…
      </button>
      {open && (
        <div role="menu" aria-label="More actions">
          {items.map(([label, icon, run]) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                run();
              }}
            >
              <Ic n={icon} s={19} /> {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const Missing = () => (
  <EmptyState
    icon="users"
    title="This profile isn’t available"
    text="They may have left, or chosen not to be listed."
    action={<Btn onClick={() => goRoute("suggestions")}>Discover people</Btn>}
  />
);

/** What to do about the connection between you, as one button. */
function ConnectButton({
  userId,
  name,
  conns,
  onNotice,
}: {
  userId: string;
  name: string;
  conns: ReturnType<typeof useConnections>;
  onNotice: (m: string) => void;
}) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const state = conns.link.get(userId) ?? "none";
  const connect = async () => {
    if (!user) return goRoute("login");
    setBusy(true);
    try {
      await api.post("/connections", { receiver_id: userId });
      conns.reload();
      onNotice(`Connection request sent to ${name}`);
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't send that request."));
    } finally {
      setBusy(false);
    }
  };
  if (state === "received") return <Btn onClick={() => goRoute("invitations")}>Answer invitation</Btn>;
  if (state !== "none")
    return (
      <Btn v="gray" icon="check" disabled>
        {state === "connected" ? "Connected" : "Pending"}
      </Btn>
    );
  return (
    <Btn icon="plus" disabled={busy || (conns.loading && !conns.data)} onClick={connect}>
      Connect
    </Btn>
  );
}

/** #engineer/ID: someone's professional page, also open to visitors. */
export function PersonPage({ id: given }: { id?: string }) {
  const { user } = useAuth();
  const [stored] = useState(
    () => new URLSearchParams(window.location.search).get("id") || sessionStorage.getItem("rap-person-id") || "",
  );
  const id = given ?? stored;
  const q = useApi<Person>(id ? `/engineers/${id}` : null);
  useTrackView("profile", id);
  const p = q.data;
  const self = !!p && p.user_id === user?.id;
  const reviews = useApi<Review[]>(p?.user_id ? `/trust/reviews/${p.user_id}` : null);
  const trust = useApi<Trust>(p?.user_id ? `/trust/scores/${p.user_id}` : null);
  const conns = useConnections();
  const blocks = useApi<{ user_id: string }[]>(user ? "/blocks" : null);
  const jobs = useApi<{ id: string; title: string; is_active?: boolean; expired_at?: string | null }[]>(
    isMember(user) ? "/jobs/company" : null,
    { limit: 100 },
  );
  const applicants = useApi<{ application: { status: string }; candidate: { id: string } }[]>(
    isMember(user) && p && !self ? "/applications/company" : null,
    { limit: 100 },
  );
  const [open, setOpen] = useState<"" | "invite" | "block" | "share">("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  if (q.error && statusOf(q.error) !== 404)
    return <ErrorState title="We couldn’t load this profile." onRetry={q.reload} />;
  if (!id || q.error) return <Missing />;
  if (!p) return <LoadingState text="Loading profile…" />;

  const name = displayName(p);
  const first = p.full_name?.trim().split(" ")[0] || "This person";
  const canHire = arr(applicants.data).some(
    (a) => a.candidate.id === p.user_id && ["SHORTLISTED", "ACCEPTED"].includes(a.application.status),
  );
  const openJobs = arr(jobs.data).filter((j) => j.is_active && !j.expired_at);
  const blocked = arr(blocks.data).some((b) => b.user_id === p.user_id);
  const act = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      setNotice(ok);
      setOpen("");
    } catch (e) {
      setNotice(extractErrorMessage(e, fail));
    } finally {
      setBusy(false);
    }
  };
  const block = (on: boolean) =>
    act(
      async () => {
        await (on ? api.post("/blocks", { user_id: p.user_id }) : api.delete(`/blocks/${p.user_id}`));
        blocks.reload();
        conns.reload();
      },
      on ? `${name} is blocked. They can't message you or send requests.` : `${name} is unblocked.`,
      "Couldn't update that block.",
    );
  const shared = p.is_public !== false;
  const skills = uniqueSkills(p.skills);
  const rated = trust.data?.review_count
    ? `${trust.data.rating_avg.toFixed(1)}★ from ${trust.data.review_count} ${trust.data.review_count === 1 ? "review" : "reviews"}`
    : null;
  const nothing =
    !p.bio && !skills.length && !arr(p.experience).length && !arr(p.projects).length && !arr(p.education).length;
  return (
    <div className="rap-pf">
      <Hero
        name={name}
        headline={p.headline || p.primary_role || "Professional"}
        facts={[
          p.location,
          p.years_of_experience ? `${p.years_of_experience} years` : null,
          connectionsLabel(p.connection_count),
          rated,
        ]}
        cover={p.cover_url}
        photo={p.avatar_url}
        badges={
          <>
            {p.is_verified && <Badge kind="blue">Verified</Badge>}
            {p.is_open_to_work && <Badge kind="good">Open to work</Badge>}
          </>
        }
      >
        {self ? (
          <Btn icon="edit" onClick={() => goRoute("profile")}>
            Edit my profile
          </Btn>
        ) : blocked ? (
          <Btn v="gray" disabled={busy} onClick={() => block(false)}>
            Unblock
          </Btn>
        ) : (
          <>
            {canHire && <Btn onClick={() => goRoute("contracts?hire=" + encodeURIComponent(p.user_id))}>Hire</Btn>}
            <ConnectButton userId={p.user_id} name={name} conns={conns} onNotice={setNotice} />
            <Btn
              v={conns.link.get(p.user_id) === "connected" ? "primary" : "soft"}
              icon="chat"
              onClick={() => (user ? message(p.user_id) : goRoute("login"))}
            >
              Message
            </Btn>
          </>
        )}
        {!blocked && (
          <More
            items={[
              ...(isMember(user) && !self
                ? ([
                    ["Invite to job", "briefcase", () => setOpen("invite")],
                    ...(canHire
                      ? []
                      : [["Make an offer", "file", () => goRoute("contracts?hire=" + encodeURIComponent(p.user_id))]]),
                  ] as [string, string, () => void][])
                : []),
              ...(shared
                ? ([["Share profile", "send", () => setOpen("share")]] as [string, string, () => void][])
                : []),
              ...(user && !self ? ([["Block", "lock", () => setOpen("block")]] as [string, string, () => void][]) : []),
            ]}
          />
        )}
      </Hero>
      {!!applicants.error && statusOf(applicants.error) !== 404 && (
        <ErrorState title="We couldn’t check whether you can hire them yet." onRetry={applicants.reload} />
      )}
      <div className="rap-pf-columns" data-single={!hasFacts(p) && !trust.data}>
        <main>
          {nothing && (
            <section className="rap-pf-box">
              <p className="rap-pf-note">{first} has not filled in this page yet.</p>
            </section>
          )}
          {p.bio && (
            <ProfileSection title="About">
              <p className="rap-pf-text">{p.bio}</p>
            </ProfileSection>
          )}
          {skills.length > 0 && (
            <ProfileSection title="Skills">
              {user ? (
                <Endorsements userId={p.user_id} canEndorse={!self} skills={skills} />
              ) : (
                <ul className="rap-pf-skills">
                  {skills.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              )}
            </ProfileSection>
          )}
          <ProfileHistory section="experience" rows={arr(p.experience)} />
          <ProfileHistory section="projects" rows={arr(p.projects)} />
          <ProfileHistory section="education" rows={arr(p.education)} />
          <Reviews q={reviews} />
          {user && <Posts id={p.user_id} />}
        </main>
        <aside>
          {hasFacts(p) && (
            <section className="rap-pf-box" aria-label={`How ${first} works`}>
              <h2>How {first} works</h2>
              <Facts p={p} />
            </section>
          )}
          {trust.data && (
            <section className="rap-pf-box rap-pf-trust" aria-label="Trust score">
              <b>{Math.round(trust.data.overall_score)}</b>
              <div>
                <h2>Trust score</h2>
                <p>Out of 100: proven identity, a complete profile, reviews and work done here.</p>
              </div>
            </section>
          )}
        </aside>
      </div>
      <Modal open={open === "invite"} onClose={() => setOpen("")} title={`Invite ${name} to apply`}>
        {jobs.loading ? (
          <LoadingState text="Loading your jobs…" />
        ) : jobs.error && statusOf(jobs.error) !== 404 ? (
          <ErrorState title="We couldn’t load your jobs." onRetry={jobs.reload} />
        ) : openJobs.length ? (
          <div className="rap-pp-jobs">
            {openJobs.map((j) => (
              <button
                key={j.id}
                type="button"
                disabled={busy}
                onClick={() =>
                  act(
                    () => api.post(`/applications/jobs/${j.id}/invite/${p.id}`),
                    `${name} was invited to apply for ${j.title}`,
                    "Couldn't send that invitation.",
                  )
                }
              >
                {j.title}
                <Ic n="send" s={18} />
              </button>
            ))}
          </div>
        ) : (
          <EmptyState
            icon="briefcase"
            title="No open job yet"
            text="Post a job first, then invite people to it."
            action={<Btn onClick={() => goRoute("postjob")}>Post a job</Btn>}
          />
        )}
      </Modal>
      <Modal open={open === "block"} onClose={() => setOpen("")} title={`Block ${name}?`}>
        <div className="rap-pf-form">
          <p>
            They can no longer message you or ask to connect, and a connection between you ends. They are not told. You
            can unblock them here at any time.
          </p>
          <footer>
            <Btn v="gray" onClick={() => setOpen("")}>
              Cancel
            </Btn>
            <Btn disabled={busy} onClick={() => block(true)}>
              Block
            </Btn>
          </footer>
        </div>
      </Modal>
      {open === "share" && <ShareProfile id={p.id} name={name} onClose={() => setOpen("")} />}
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}

/** #member/ID: everyone has a page, also before they fill in a profile. */
export function MemberScreen({ id }: { id: string | null }) {
  const { user } = useAuth();
  const conns = useConnections();
  const q = useApi<MemberCard>(user && id ? `/members/${encodeURIComponent(id)}` : null);
  const [notice, setNotice] = useState("");
  const m = q.data;
  if (!user) return <GuestNetwork />;
  if (q.loading && !m) return <LoadingState text="Loading member…" />;
  if (q.error && statusOf(q.error) !== 404) return <ErrorState title="Couldn’t load this member" onRetry={q.reload} />;
  if (!m || q.error) return <Missing />;
  if (m.engineer_profile_id) return <PersonPage id={m.engineer_profile_id} />;
  return (
    <div className="rap-pf">
      <Hero
        name={m.full_name}
        headline={m.headline || "Remote AI Platform member"}
        facts={[m.location, joined(m.joined_at)]}
        photo={m.avatar_url}
      >
        {m.connection === "declined" ? (
          <span className="rap-pp-state">You declined this request</span>
        ) : (
          <ConnectButton userId={m.id} name={m.full_name} conns={conns} onNotice={setNotice} />
        )}
        {conns.link.get(m.id) === "connected" && (
          <Btn icon="chat" onClick={() => message(m.id)}>
            Message
          </Btn>
        )}
      </Hero>
      <Posts id={m.id} />
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
