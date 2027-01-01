import { Photo, photoFor } from "@/components/Photo";
import { useState } from "react";
import { Av, Btn, Card } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, goRoute, displayName, statusOf } from "./live";

const INVITE_KEY = "rap-invite-token";

type Suggestion = {
  id: string;
  full_name: string;
  headline?: string | null;
  engineer_profile_id?: string | null;
  reasons: string[];
};

/** Suggestions from on-platform signals only (shared organization, public
 * groups, shared skills on public profiles). No contact uploads. */
export function PeopleYouMayKnow({ onNotice }: { onNotice: (m: string) => void }) {
  const { user } = useAuth();
  const list = useApi<Suggestion[]>(user ? "/connections/suggestions" : null, { limit: 8 });
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const connect = async (id: string) => {
    try {
      await api.post("/connections", { receiver_id: id });
      setSent((s) => ({ ...s, [id]: true }));
      onNotice("Connection request sent");
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't send that request."));
    }
  };
  const people = list.data ?? [];
  return (
    <Card c="rounded-lg" p={false}>
      <p className="p-4 font-bold">People you may know</p>
      {list.loading && !list.data && <p className="border-t border-slate-100 p-4 text-sm text-slate-500">Loading…</p>}
      {people.length > 0 && (
        <div className="rap-pymk-grid border-t border-slate-100 p-4">
          {people.map((p) => {
            const open = () =>
              goRoute(
                p.engineer_profile_id
                  ? `engineer/${encodeURIComponent(p.engineer_profile_id)}`
                  : `member/${encodeURIComponent(p.id)}`,
              );
            return (
              <article key={p.id} className="rap-pymk-card">
                <div className="rap-pymk-cover">
                  <Photo name={photoFor(p.headline || "", p.id)} sizes="260px" />
                </div>
                <button
                  aria-label={`View ${displayName(p)}’s profile`}
                  onClick={open}
                  className="-mt-10 self-center rounded-full border-4 border-surface"
                >
                  <Av name={displayName(p)} s={80} />
                </button>
                <div className="flex flex-1 flex-col px-3 pb-3 pt-2">
                  <button className="font-semibold leading-tight enabled:hover:underline" onClick={open}>
                    {displayName(p)}
                  </button>
                  <p className="mt-1 line-clamp-2 min-h-[2.5em] text-sm text-slate-500">{p.headline || ""}</p>
                  {p.reasons[0] && <p className="mt-2 text-xs text-slate-500">{p.reasons[0]}</p>}
                  <div className="mt-auto pt-3">
                    <Btn
                      full
                      disabled={sent[p.id]}
                      v={sent[p.id] ? "gray" : "outline"}
                      sm
                      onClick={() => !sent[p.id] && connect(p.id)}
                    >
                      {sent[p.id] ? "Requested" : "Connect"}
                    </Btn>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {!!list.error && (
        <div className="p-4" role="alert">
          Couldn’t load suggestions.{" "}
          <button className="text-link underline" onClick={list.reload}>
            Retry
          </button>
        </div>
      )}
      {!list.loading && !list.error && !people.length && (
        <div className="border-t border-slate-100 p-4 text-sm text-slate-500">
          <p>
            Suggestions come from what you share here: your organisation, the public groups you join and the skills on
            your profile. Add skills or join a community to see people with the same interests.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn v="outline" sm onClick={() => goRoute("groups")}>
              Find a community
            </Btn>
            <Btn v="outline" sm onClick={() => goRoute("companies")}>
              Browse companies
            </Btn>
            <Btn v="outline" sm onClick={() => goRoute("profile")}>
              Add skills
            </Btn>
          </div>
        </div>
      )}
    </Card>
  );
}

/** A personal invite link the member shares themselves (copy, or their own
 * email app). Emailing invitations is a separate, opt-in flow (GoogleContacts). */
export function InviteLink({ onNotice }: { onNotice: (m: string) => void }) {
  const [link, setLink] = useState("");
  const [creating, setCreating] = useState(false);
  const create = async () => {
    setCreating(true);
    try {
      const r = await api.post("/invites");
      const url = `${window.location.origin}/#network?invite=${encodeURIComponent(r.data.token)}`;
      setLink(url);
      try {
        await navigator.clipboard.writeText(url);
        onNotice("Invite link copied. It works for 30 days.");
      } catch {
        onNotice("Invite link ready. It works for 30 days.");
      }
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't create an invite link."));
    } finally {
      setCreating(false);
    }
  };
  const mail = link
    ? `mailto:?subject=${encodeURIComponent("Join me on Remote AI Platform")}&body=${encodeURIComponent(
        `I'm using Remote AI Platform for remote work. Join and connect with me: ${link}`,
      )}`
    : undefined;
  return (
    <div className="rap-panel rap-invite-card p-4">
      <p className="font-bold text-slate-900">Invite people you work with</p>
      <p className="mt-1 text-sm text-slate-500">
        Create a personal link. Recipients can choose to send you a connection request.
      </p>
      <Btn v="outline" sm c="mt-3" disabled={creating} onClick={create}>
        {creating ? "Creating link…" : "Create invite link"}
      </Btn>
      {link && (
        <div className="mt-3 space-y-2">
          <input
            readOnly
            aria-label="Your invite link"
            value={link}
            className="w-full rounded border border-slate-300 bg-surface px-2 py-1 text-xs"
            onFocus={(e) => e.currentTarget.select()}
          />
          <a href={mail} className="text-sm font-semibold text-link hover:underline">
            Send it from your email app
          </a>
        </div>
      )}
    </div>
  );
}

function readInviteToken(): string | null {
  const q = (window.location.hash.split("?")[1] || "").trim();
  const fromHash = new URLSearchParams(q).get("invite");
  try {
    if (fromHash) localStorage.setItem(INVITE_KEY, fromHash);
    return fromHash || localStorage.getItem(INVITE_KEY);
  } catch {
    return fromHash;
  }
}

/** Shown when someone opens an invite link: who invited them, and a button to
 * send that person a connection request (sign-in first if needed). */
export function InviteBanner({ onNotice }: { onNotice: (m: string) => void }) {
  const { user } = useAuth();
  const [accepting, setAccepting] = useState(false);
  const [token, setToken] = useState<string | null>(readInviteToken);
  const info = useApi<{ inviter: { full_name?: string; headline?: string } }>(
    token ? `/invites/resolve/${encodeURIComponent(token)}` : null,
  );
  const clear = () => {
    try {
      localStorage.removeItem(INVITE_KEY);
    } catch {}
    const [path, query] = window.location.hash.split("?");
    const params = new URLSearchParams(query);
    if (params.get("invite") === token) {
      params.delete("invite");
      window.history.replaceState(window.history.state, "", path + (params.size ? "?" + params : ""));
    }
    setToken(null);
  };
  if (!token) return null;
  if (info.loading) return <p role="status">Checking your invite…</p>;
  if (info.error) {
    return (
      <Card c="rounded-lg">
        {statusOf(info.error) === 404 ? (
          <p role="alert">This invite link is no longer valid.</p>
        ) : (
          <div role="alert">
            Couldn’t check this invite.{" "}
            <Btn v="outline" sm onClick={info.reload}>
              Retry
            </Btn>
          </div>
        )}
        <Btn v="ghost" sm disabled={accepting} onClick={clear}>
          Dismiss
        </Btn>
      </Card>
    );
  }
  const name = info.data?.inviter.full_name || "A member";
  const accept = async () => {
    if (!user) {
      goRoute("login");
      return;
    }
    setAccepting(true);
    try {
      const { data } = await api.post(`/invites/accept/${encodeURIComponent(token)}`);
      if (data.created !== false) onNotice(`Connection request sent to ${name}`);
      else if (data.status === "ACCEPTED") onNotice(`You’re already connected with ${name}.`);
      else if (data.status === "PENDING") onNotice(`A request between you and ${name} is already pending.`);
      else onNotice("A previous request exists. No new request was sent.");
      clear();
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't use that invite."));
    } finally {
      setAccepting(false);
    }
  };
  return (
    <Card c="rounded-lg">
      <p className="font-bold">{name} invited you to connect</p>
      {info.data?.inviter.headline && <p className="text-sm text-slate-500">{info.data.inviter.headline}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn v="primary" sm disabled={accepting} onClick={accept}>
          {user ? "Send connection request" : "Sign in to connect"}
        </Btn>
        <Btn v="ghost" sm disabled={accepting} onClick={clear}>
          Not now
        </Btn>
      </div>
    </Card>
  );
}
