"use client";

// "Draft with AI" for the Easy Apply cover note (RAP-F-037): POST /applications/jobs/{id}/draft is one AI
// call that returns a draft only. It fills the cover note box for the member to edit; nothing is sent until
// they submit the application. Anything the draft says that the profile does not support is listed.
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn } from "./rap_kit";
import { sure } from "./sure";

type Draft = { text: string; prompt_version: string; check: string[] };

export function CoverDraftButton({
  jobId,
  hasText,
  onDraft,
}: {
  jobId: string;
  hasText: boolean;
  onDraft: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<string[]>([]);
  const draft = async () => {
    if (hasText && !(await sure("Replace your cover note with an AI draft?", "Replace", undefined, true))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<Draft>(`/applications/jobs/${encodeURIComponent(jobId)}/draft`);
      onDraft(res.data.text);
      setCheck(res.data.check);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t draft a cover note. Try again."));
    }
    setBusy(false);
  };
  return (
    <div className="mt-1 space-y-1 text-xs">
      <div className="flex items-center gap-2">
        <Btn type="button" sm v="outline" disabled={busy} onClick={draft}>
          {busy ? "Drafting…" : "Draft with AI"}
        </Btn>
        <span className="text-slate-500">Uses one AI call. Edit the draft before you send.</span>
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {!!check.length && (
        <div role="status" className="text-amber-800">
          Check before sending: the draft {check.join("; ")}.
        </div>
      )}
    </div>
  );
}
