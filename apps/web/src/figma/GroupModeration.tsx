import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi, displayName } from "./live";
import { Av, Btn } from "./rap_kit";

type Member = {
  id: string;
  user_id: string;
  role: string;
  member?: { full_name?: string; avatar_url?: string | null };
};

export function GroupModeration({
  groupId,
  ownerId,
  onChange,
}: {
  groupId: string;
  ownerId: string;
  onChange: () => void;
}) {
  const [tab, setTab] = useState("Requests");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requests = tab === "Requests";
  const list = useApi<Member[]>(requests ? `/groups/${groupId}/membership-requests` : `/groups/${groupId}/members`, {
    page,
    page_size: 20,
    ...(requests ? {} : { member_status: tab === "Banned" ? "banned" : "active" }),
  });
  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      setError("");
      list.reload();
      onChange();
    } catch (e) {
      setError(extractErrorMessage(e, "Unable to update membership."));
    } finally {
      setBusy(false);
    }
  }
  const TABS = [
    ["Requests", "Waiting for you"],
    ["Members", "Members and roles"],
    ["Banned", "Removed"],
  ] as const;
  const EMPTY: Record<string, string> = {
    Requests: "Nobody is waiting. New requests appear here.",
    Members: "No members yet.",
    Banned: "Nobody has been removed.",
  };
  return (
    <section aria-label="Group moderation">
      <h2>People</h2>
      <div className="rap-cm-chips" role="group" aria-label="Which people">
        {TABS.map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id);
              setPage(1);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {!!(error || list.error) && (
        <p role="alert" className="rap-gig-error">
          {error || "We couldn’t load this list."}{" "}
          <button type="button" className="underline" onClick={list.reload}>
            Try again
          </button>
        </p>
      )}
      {list.loading && !list.data && <p role="status">Loading…</p>}
      {!list.loading && !list.error && !list.data?.length && <p className="rap-ac-card rap-cm-text">{EMPTY[tab]}</p>}
      <ul className="rap-cm-mod">
        {!list.error &&
          list.data?.map((m) => {
            const name = displayName(m.member ?? "");
            return (
              <li key={m.id} className="rap-ac-card">
                <Av name={name} src={m.member?.avatar_url} s={52} />
                <a href={`#member/${m.user_id}`}>{name}</a>
                {m.user_id === ownerId ? (
                  <span>Owner</span>
                ) : requests ? (
                  <div>
                    <Btn
                      disabled={busy}
                      aria-label={`Accept ${name}`}
                      onClick={() =>
                        act(() => api.patch(`/groups/${groupId}/members/${m.user_id}/status`, { status: "active" }))
                      }
                    >
                      Accept
                    </Btn>
                    <Btn
                      v="gray"
                      disabled={busy}
                      aria-label={`Decline ${name}`}
                      onClick={() => act(() => api.delete(`/groups/${groupId}/membership-requests/${m.user_id}`))}
                    >
                      Decline
                    </Btn>
                  </div>
                ) : (
                  <div>
                    {tab === "Members" && (
                      <select
                        aria-label={`Role for ${name}`}
                        value={m.role}
                        disabled={busy}
                        onChange={(e) =>
                          act(() => api.patch(`/groups/${groupId}/members/${m.user_id}/role`, { role: e.target.value }))
                        }
                      >
                        <option value="member">Member</option>
                        <option value="moderator">Moderator</option>
                        <option value="admin">Admin</option>
                      </select>
                    )}
                    <Btn
                      v="gray"
                      disabled={busy}
                      aria-label={tab === "Banned" ? `Let ${name} back in` : `Remove ${name}`}
                      onClick={() =>
                        act(() =>
                          api.patch(`/groups/${groupId}/members/${m.user_id}/status`, {
                            status: tab === "Banned" ? "active" : "banned",
                          }),
                        )
                      }
                    >
                      {tab === "Banned" ? "Let back in" : "Remove"}
                    </Btn>
                  </div>
                )}
              </li>
            );
          })}
      </ul>
      {(page > 1 || (list.data?.length ?? 0) >= 20) && (
        <nav aria-label="People pages" className="rap-gig-acts">
          <Btn v="gray" disabled={page === 1 || busy} onClick={() => setPage(page - 1)}>
            Previous
          </Btn>
          <Btn v="gray" disabled={busy || (list.data?.length ?? 0) < 20} onClick={() => setPage(page + 1)}>
            Next
          </Btn>
        </nav>
      )}
    </section>
  );
}
