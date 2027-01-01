import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Modal } from "./rap_kit";

export function useOutboundApply(notify: (message: string) => void) {
  const [job, setJob] = useState<{ path: string; title: string; opened: Promise<boolean> } | null>(null);
  const [returned, setReturned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!job) return;
    const show = () => setReturned(true);
    window.addEventListener("focus", show);
    return () => window.removeEventListener("focus", show);
  }, [job]);

  function openExternal(id: string, title: string, url: string) {
    window.open(url, "_blank", "noopener");
    setReturned(false);
    setError(false);
    const path = `/applications/external/${id}`;
    const opened = api.post(path).then(() => true, () => {
      notify("Couldn’t update your tracker. Please try again.");
      return false;
    });
    setJob({ path, title, opened });
  }

  async function respond(answer: string) {
    if (!job) return;
    setSaving(true);
    try {
      if (!(await job.opened)) await api.post(job.path);
      await api.post(`${job.path}?answer=${answer}`);
      setJob(null);
      notify("Tracker updated.");
    } catch { setError(true); }
    finally { setSaving(false); }
  }

  const prompt = <Modal open={returned && !!job} onClose={() => setJob(null)} title="Did you apply?">
    <p>{job?.title}</p>
    <div className="flex flex-wrap gap-2">
      {Object.entries({ yes: "Yes", later: "Not yet", no: "Not for me" }).map(([answer, label]) =>
        <button key={answer} disabled={saving} className="rap-pill-btn" onClick={() => respond(answer)}>{label}</button>)}
    </div>
    {error && <p role="alert">Couldn’t update your tracker. Please try again.</p>}
  </Modal>;
  return { openExternal, prompt };
}
