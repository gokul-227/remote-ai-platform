"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";

const key = "rap.jobAlert";
type Topic = { training?: boolean; name: string; query?: string; jobType?: string; location?: string };

export function AlertContext({ training, name, query, jobType, location }: Topic) {
  const { user, loading } = useAuth();
  useEffect(() => {
    if (user || loading || !(training || query || jobType || location)) return;
    try {
      sessionStorage.setItem(key, JSON.stringify({ training, name: name.slice(0, 100), query, jobType, location, at: Date.now() }));
    } catch { /* Optional suggestion. */ }
  }, [training, name, query, jobType, location, user, loading]);
  return null;
}

export function SignupAlert({ created }: { created?: string }) {
  const [topic] = useState<Topic | null>(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(key) || "null");
      const time = Date.parse(created ?? "");
      if (typeof value?.name === "string" && time >= value.at - 5000 && Date.now() - time < 3600000) return value;
    } catch { /* Optional suggestion. */ }
    return null;
  });
  const [state, set] = useState("ready");
  useEffect(() => {
    if (topic) sessionStorage.removeItem(key);
  }, [topic]);
  if (!topic || state === "closed") return null;
  async function save(t: Topic) {
    set("saving");
    try {
      // Loaded on demand: public landing pages render this for every visitor (F063).
      const { default: api } = await import("@/lib/api");
      await api.post("/jobs/saved-searches", { name: t.name, frequency: "weekly", alerts: true,
        params: { training: t.training, query: t.query, job_type: t.jobType ? [t.jobType] : undefined, location: t.location } });
      set("saved");
    } catch { set("error"); }
  }
  return <section className="p-4" aria-label="Weekly job alert">
    {state === "saved" ? <p role="status">Weekly job alert saved.</p> : <>
      <p>Get a weekly email when new jobs match.</p>
      <button className="rap-pill-btn primary" disabled={state === "saving"} onClick={() => save(topic)}>
        {state === "saving" ? "Saving…" : `Email me new ${topic.name} jobs`}
      </button>
      {state === "error" && <p role="alert">Couldn’t save your alert. Please try again.</p>}
    </>}
    <button className="rap-pill-btn" disabled={state === "saving"} onClick={() => set("closed")}>
      {state === "saved" ? "Close" : "No thanks"}
    </button>
  </section>;
}
