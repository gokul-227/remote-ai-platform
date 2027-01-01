import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "./live";
import { Btn, Ic } from "./rap_kit";

export function PrivateGroupAccess({ groupId, onApproved }: { groupId: string; onApproved: () => void }) {
  const membership = useApi<{ status: string | null }>(`/groups/${groupId}/membership`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { reload } = membership;
  const status = membership.data?.status;
  useEffect(() => {
    if (status === "active") onApproved();
    if (status !== "pending") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [status, onApproved, reload]);
  async function act(action: "join" | "leave") {
    setBusy(true);
    try {
      await api.post(`/groups/${groupId}/${action}`);
      setError("");
      reload();
    } catch (e) {
      setError(extractErrorMessage(e, "Unable to update your request."));
    } finally {
      setBusy(false);
    }
  }
  const again = (
    <Btn v="gray" onClick={reload}>
      Check again
    </Btn>
  );
  return (
    <section className="rap-cm-ask rap-cm-door" aria-label="Private group access">
      <Ic n="lock" s={44} />
      {!!membership.error ? (
        <>
          <h1>We couldn’t check your access</h1>
          {again}
        </>
      ) : membership.loading && !status ? (
        <h1 role="status">Checking membership…</h1>
      ) : status === "pending" ? (
        <>
          <h1>Request sent</h1>
          <p>The group’s admins decide. You get a notification when you’re in.</p>
          <div className="rap-gig-acts">
            {again}
            <Btn v="gray" disabled={busy} onClick={() => act("leave")}>
              Cancel request
            </Btn>
          </div>
        </>
      ) : status === "banned" ? (
        <>
          <h1>You can’t open this group</h1>
          <p>Your access to this group is restricted.</p>
        </>
      ) : status === "active" ? (
        <h1 role="status">Opening group…</h1>
      ) : (
        <>
          <h1>This group is private</h1>
          <p>Ask to join. Its admins say yes or no.</p>
          <Btn disabled={busy} onClick={() => act("join")}>
            Ask to join
          </Btn>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
