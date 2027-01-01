import { useState } from "react";
import { Btn, Card } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, goRoute, statusOf } from "./live";

const INVITE_KEY = "rap-invite-token";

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
