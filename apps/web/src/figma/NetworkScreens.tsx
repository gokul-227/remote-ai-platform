import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { MemberDetails, OtherMembers, useMemberDetails } from "./PeopleProfile";
import { GuestNetwork, joined, message, personRoute, useConnections, type MemberCard } from "./People";
import { Av, Btn, Card, Notice } from "./rap_kit";
import { goRoute, useApi, safeHref, statusOf } from "./live";
import { NetworkPeople } from "./NetworkPeople";
import { EmptyState, ErrorState, LoadingState } from "./States";

/** Keep the directory identity visible and link to the full professional profile. */
export function MemberScreen({ id }: { id: string | null }) {
  const { user } = useAuth();
  const conns = useConnections();
  const q = useApi<MemberCard>(user && id ? `/members/${encodeURIComponent(id)}` : null);
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState("");
  const m = q.data;
  const details = useMemberDetails(m?.engineer_profile_id);
  const cover = safeHref(details.data?.cover_url);
  const [failedCover, setFailedCover] = useState<string>();
  const [sending, setSending] = useState(false);

  if (!user) return <GuestNetwork />;
  if (q.loading && !m) return <LoadingState text="Loading member…" />;
  if (q.error && statusOf(q.error) !== 404) return <ErrorState title="Couldn’t load this member" onRetry={q.reload} />;
  if (!m || q.error)
    return (
      <EmptyState
        icon="users"
        title="This member isn’t available"
        text="They may have left, or chosen not to be listed."
        action={<Btn onClick={() => goRoute("suggestions")}>People you may know</Btn>}
      />
    );
  const connect = async () => {
    setSending(true);
    try {
      await api.post("/connections", { receiver_id: m.id });
      setSent(true);
      setNotice(`Connection request sent to ${m.full_name}`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that request."));
    } finally {
      setSending(false);
    }
  };
  const state = sent ? "sent" : m.connection;
  return (
    <div className="rap-network">
      <section className="rap-member-head" aria-label={m.full_name}>
        <div className="rap-member-cover">
          {cover && cover !== failedCover && (
            <img
              src={cover}
              alt=""
              className="relative h-full w-full object-cover"
              onError={() => setFailedCover(cover)}
            />
          )}
        </div>
        <div className="rap-member-who">
          <Av name={m.full_name} s={132} src={m.avatar_url} />
          <div className="min-w-0 flex-1">
            <h1>{m.full_name}</h1>
            <p>{m.headline || "Remote AI Platform member"}</p>
          </div>
          {m.engineer_profile_id && (
            <Btn v="soft" onClick={() => goRoute(personRoute(m.id, m.engineer_profile_id))}>
              Full profile
            </Btn>
          )}
        </div>
      </section>
      <div className="people-columns">
        <MemberDetails
          id={m.id}
          q={details}
          location={m.location}
          skills={details.data?.skills ?? m.skills}
          joined={joined(m.joined_at)}
        />
        <aside className="space-y-3">
          <Card>
            <h2>Contact</h2>
            <div className="mt-3">
              {state === "declined" && <p>No active connection</p>}
              {state === "none" && (
                <Btn icon="plus" disabled={sending} onClick={connect}>
                  Connect
                </Btn>
              )}
              {state === "sent" && <span className="rap-person-state">Request pending</span>}
              {state === "received" && <Btn onClick={() => goRoute("invitations")}>Answer invitation</Btn>}
              {state === "connected" && (
                <Btn icon="chat" onClick={() => message(m.id)}>
                  Message
                </Btn>
              )}
            </div>
          </Card>
          <OtherMembers id={m.id} />
        </aside>
      </div>
      <NetworkPeople
        exclude={new Set([...conns.known, m.id])}
        pendingOut={new Set(conns.sent.map((c) => c.receiver_id))}
        onSent={conns.reload}
        onNotice={setNotice}
      />
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
