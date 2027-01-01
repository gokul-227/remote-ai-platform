import { Photo, photoFor } from "@/components/Photo";
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Av, Btn, Ic } from "./rap_kit";
import { displayName, goRoute, safeHref, useApi } from "./live";
import { EmptyState, ErrorState, LoadingState } from "./States";

/** A person card on the My Network landing (from suggestions or the public directory). */
export type NetPerson = {
  userId: string;
  profileId?: string | null;
  name: string;
  headline?: string | null;
  reason?: string | null;
  location?: string | null;
  photo?: string | null;
};

type Suggestion = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
  headline?: string | null;
  engineer_profile_id?: string | null;
  reasons?: string[];
};
type Profile = {
  id: string;
  user_id: string;
  full_name?: string | null;
  headline?: string | null;
  primary_role?: string | null;
  location?: string | null;
  profile_image_url?: string | null;
  skills?: string[];
  is_open_to_work?: boolean;
  created_at?: string;
};

const UNNAMED = displayName("");
const safePhoto = (u?: string | null) => safeHref(u) ?? null;

function fromProfile(p: Profile, mySkills: string[], fallback?: string): NetPerson {
  const mine = new Set(mySkills.map((s) => s.toLowerCase()));
  const shared = (p.skills ?? []).filter((s) => mine.has(s.toLowerCase()));
  return {
    userId: p.user_id,
    profileId: p.id,
    name: displayName(p),
    headline: p.headline || p.primary_role,
    reason: shared.length
      ? `${shared.length} shared ${shared.length === 1 ? "skill" : "skills"}: ${shared.slice(0, 2).join(", ")}`
      : fallback,
    location: p.location,
    photo: safePhoto(p.profile_image_url),
  };
}

/**
 * Builds the landing sections. Every list excludes the viewer (by user id and
 * own profile id), people already connected or invited, unnamed profiles and
 * anyone shown in an earlier section.
 */
/** A stable cover colour per person, so a grid of cards reads as people, not placeholders. */
const tone = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 6;

export function buildSections(input: {
  me?: string;
  myProfileId?: string | null;
  exclude: Set<string>;
  mySkills: string[];
  suggestions: Suggestion[];
  field: Profile[];
  openToWork: Profile[];
  recent: Profile[];
}): { key: string; title: string; people: NetPerson[] }[] {
  const seen = new Set<string>();
  const keep = (p: NetPerson) => {
    if (!p.userId || p.userId === input.me || seen.has(p.userId) || input.exclude.has(p.userId)) return false;
    if (input.myProfileId && p.profileId === input.myProfileId) return false;
    if (!p.name || p.name === UNNAMED) return false;
    seen.add(p.userId);
    return true;
  };
  const pymk = input.suggestions
    .map((s): NetPerson => ({
      userId: s.id,
      profileId: s.engineer_profile_id,
      name: displayName(s),
      headline: s.headline,
      reason: s.reasons?.[0],
      photo: safePhoto(s.avatar_url),
    }))
    .filter(keep);
  const field = input.field.map((p) => fromProfile(p, input.mySkills, "Works in your field")).filter(keep);
  const open = input.openToWork.map((p) => fromProfile(p, input.mySkills, "Open to work")).filter(keep);
  const recent = [...input.recent]
    .sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? "") || 0)
    .map((p) => fromProfile(p, input.mySkills, "Recently joined"))
    .filter(keep);
  return [
    { key: "pymk", title: "People you may know", people: pymk.slice(0, 12) },
    { key: "field", title: "Professionals in your field", people: field.slice(0, 8) },
    { key: "open", title: "Open to work near you", people: open.slice(0, 8) },
    { key: "recent", title: "Recently joined", people: recent.slice(0, 8) },
  ];
}

export function PersonCard({
  p,
  sent,
  onConnect,
  onDismiss,
}: {
  p: NetPerson;
  sent: boolean;
  onConnect: () => void;
  onDismiss: () => void;
}) {
  const open = () =>
    goRoute(p.profileId ? `engineer/${encodeURIComponent(p.profileId)}` : `member/${encodeURIComponent(p.userId)}`);
  return (
    <article className="rap-netcard" aria-label={p.name}>
      <div className="rap-netcard-cover" data-tone={tone(p.name)}>
        <Photo name={photoFor(p.headline || "", p.userId)} sizes="260px" />
      </div>
      <button aria-label={`Dismiss ${p.name}`} className="rap-netcard-dismiss" onClick={onDismiss}>
        <Ic n="x" s={16} />
      </button>
      <button className="rap-netcard-photo" onClick={open} aria-label={`Open ${p.name}'s profile`}>
        {safeHref(p.photo) ? (
          <img src={safeHref(p.photo)} alt="" width={96} height={96} />
        ) : (
          <Av name={p.name} s={96} />
        )}
      </button>
      <div className="rap-netcard-body">
        <button className="rap-netcard-name" onClick={open}>
          {p.name}
        </button>
        <p className="rap-netcard-headline">{p.headline || ""}</p>
        {p.reason && (
          <p className="rap-netcard-meta">
            <Ic n="spark" s={14} />
            <span>{p.reason}</span>
          </p>
        )}
        {p.location && (
          <p className="rap-netcard-meta">
            <Ic n="pin" s={14} />
            <span>{p.location}</span>
          </p>
        )}
        <div className="rap-netcard-action">
          <Btn
            full
            sm
            v={sent ? "gray" : "soft"}
            disabled={sent}
            aria-label={sent ? `Request sent to ${p.name}` : `Connect with ${p.name}`}
            onClick={() => !sent && onConnect()}
          >
            {sent ? "Pending" : "Connect"}
          </Btn>
        </div>
      </div>
    </article>
  );
}

/** "People you may know" and directory sections for the My Network landing. */
export function NetworkPeople({
  exclude,
  pendingOut,
  onSent,
  onNotice,
  full = false,
}: {
  /** User ids already connected (or invited you). */
  exclude: Set<string>;
  /** User ids you already invited. */
  pendingOut: Set<string>;
  onSent?: () => void;
  onNotice: (m: string) => void;
  /** The "People you may know" screen itself: its first section needs no link back to it. */
  full?: boolean;
}) {
  const { user } = useAuth();
  const mine = useApi<Profile>(user ? "/engineers/me" : null);
  const mySkills = (mine.data?.skills ?? []).slice(0, 5);
  const suggestions = useApi<Suggestion[]>(user ? "/connections/suggestions" : null, { limit: 12 });
  const field = useApi<Profile[]>(
    user ? "/engineers/search" : null,
    mySkills.length ? { skills: mySkills, limit: 24 } : { query: mine.data?.primary_role || undefined, limit: 24 },
  );
  const openToWork = useApi<Profile[]>(user ? "/engineers/search" : null, {
    is_open_to_work: true,
    location: mine.data?.location || undefined,
    limit: 24,
  });
  const recent = useApi<Profile[]>(user ? "/engineers" : null, { limit: 50 });
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [gone, setGone] = useState<Record<string, boolean>>({});
  const arr = <T,>(x: T[] | undefined) => (Array.isArray(x) ? x : []);
  const sections = buildSections({
    me: user?.id,
    myProfileId: mine.data?.id,
    exclude,
    mySkills,
    suggestions: arr(suggestions.data),
    field: arr(field.data),
    openToWork: arr(openToWork.data),
    recent: arr(recent.data),
  });
  const connect = async (p: NetPerson) => {
    try {
      await api.post("/connections", { receiver_id: p.userId });
      setSent((s) => ({ ...s, [p.userId]: true }));
      onNotice(`Connection request sent to ${p.name}`);
      onSent?.();
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't send that request."));
    }
  };
  const sources = [suggestions, recent, field, openToWork];
  const loading = sources.some((q) => q.loading && !q.data);
  const visible = sections.map((s) => ({ ...s, people: s.people.filter((p) => !gone[p.userId]) }));
  if (loading && !visible.some((s) => s.people.length)) return <LoadingState text="Finding people for you…" />;
  if (sources.some((q) => q.error) && !visible.some((s) => s.people.length))
    return (
      <ErrorState
        title="Couldn’t load suggestions"
        onRetry={() => {
          sources.forEach((q) => q.reload());
        }}
      />
    );
  if (!visible.some((s) => s.people.length))
    return (
      <EmptyState
        icon="users"
        title="No suggestions yet"
        text="Add skills to your profile or join a community to meet professionals who share your interests."
        action={<Btn onClick={() => goRoute("engineers")}>Browse people</Btn>}
      />
    );
  return (
    <>
      {visible
        .filter((s) => s.people.length)
        .map((s) => (
          <section key={s.key} aria-label={s.title} className="rap-netsec">
            <div className="rap-netsec-head">
              <h2>{full && s.key === "pymk" ? "Suggested for you" : s.title}</h2>
              {!(full && s.key === "pymk") && (
                <button
                  className="rap-netsec-all"
                  onClick={() => goRoute(s.key === "pymk" ? "suggestions" : "engineers")}
                >
                  See all
                </button>
              )}
            </div>
            <div className="rap-netgrid">
              {s.people.map((p) => (
                <PersonCard
                  key={p.userId}
                  p={p}
                  sent={!!sent[p.userId] || pendingOut.has(p.userId)}
                  onConnect={() => connect(p)}
                  onDismiss={() => setGone((g) => ({ ...g, [p.userId]: true }))}
                />
              ))}
            </div>
          </section>
        ))}
    </>
  );
}
