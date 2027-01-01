import { useState } from "react";
import { displayName } from "./live";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Field, inputCls } from "./rap_kit";

export interface AdmissionMeeting {
  id: string;
  waiting_room?: boolean;
  passcode_required?: boolean;
  participants: { user_id: string; full_name: string | null; admission?: string }[];
}

/** Platform admission gates link release and signaling; provider rooms have their own security. */
export function MeetingAdmission({ meeting, onReload }: { meeting: AdmissionMeeting; onReload: () => void }) {
  const [passcode, setPasscode] = useState("");
  const [waiting, setWaiting] = useState(meeting.waiting_room ?? false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await fn();
      setMessage(message);
      setPasscode("");
      onReload();
    } catch (e) {
      setMessage(extractErrorMessage(e, "Couldn’t update meeting access."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="mt-3 text-sm">
      <summary>Waiting room and passcode</summary>
      <p className="my-2 text-slate-500">
        Decide who may join. People at the door show up on the meeting card. Saving asks everyone again.
      </p>
      <>
        <label>
          <input type="checkbox" checked={waiting} onChange={(e) => setWaiting(e.target.checked)} /> Enable waiting room
        </label>
        <Field label="New passcode (6–64 characters; empty removes it)">
          <input
            type="password"
            autoComplete="new-password"
            className={inputCls}
            value={passcode}
            maxLength={64}
            onChange={(e) => setPasscode(e.target.value)}
          />
        </Field>
        <Btn
          sm
          disabled={busy || (!!passcode && passcode.length < 6)}
          onClick={() =>
            run(
              () => api.put(`/meetings/${meeting.id}/security`, { passcode: passcode || null, waiting_room: waiting }),
              "Saved. Everyone asks to join again.",
            )
          }
        >
          Save
        </Btn>
        <ul>
          {meeting.participants.map((p) => (
            <li key={p.user_id} className="my-2">
              {displayName(p)}:{" "}
              {{ WAITING: "at the door", ADMITTED: "let in", DENIED: "not let in" }[p.admission ?? ""] ??
                "not here yet"}{" "}
              {p.admission === "WAITING" && (
                <Btn
                  sm
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => api.post(`/meetings/${meeting.id}/admission/${p.user_id}`, { admission: "ADMITTED" }),
                      "Let in.",
                    )
                  }
                >
                  Let in
                </Btn>
              )}{" "}
              {p.admission !== "DENIED" && (
                <Btn
                  sm
                  v="line"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => api.post(`/meetings/${meeting.id}/admission/${p.user_id}`, { admission: "DENIED" }),
                      "They can’t join any more.",
                    )
                  }
                >
                  Don’t let in
                </Btn>
              )}
            </li>
          ))}
        </ul>
        <Btn sm v="line" disabled={busy} onClick={onReload}>
          Refresh
        </Btn>
      </>
      {message && (
        <p role="status" className="mt-2">
          {message}
        </p>
      )}
    </details>
  );
}
