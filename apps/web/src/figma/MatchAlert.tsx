"use client";

// Match alert (RAP-F-032): a daily or weekly alert about new jobs that match the member's profile at a
// chosen score or more. One per member (GET/PUT /jobs/saved-searches/match-alert); it goes through the
// member's notification preferences for job alerts, like saved-search alerts.
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "./live";
import { Btn, inputCls } from "./rap_kit";

type MatchAlert = { id: string; alerts: boolean; frequency: "daily" | "weekly"; min_score: number };

const SCORES = [60, 70, 80, 90];

export function MatchAlertControl() {
  const [alert, setAlert] = useState<MatchAlert | null>(null);
  const [score, setScore] = useState(70);
  const [frequency, setFrequency] = useState<"daily" | "weekly">("daily");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = useApi<MatchAlert>("/jobs/saved-searches/match-alert"); // 404 until first set
  const [seen, setSeen] = useState<MatchAlert | null>(null);
  if (saved.data && typeof saved.data.min_score === "number" && saved.data !== seen) {
    // Adopt the stored alert once it loads (render-time state sync, no effect needed).
    setSeen(saved.data);
    setAlert(saved.data);
    setScore(saved.data.min_score);
    setFrequency(saved.data.frequency);
  }

  const save = async (alerts: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.put<MatchAlert>("/jobs/saved-searches/match-alert", {
        alerts,
        frequency,
        min_score: score,
      });
      setAlert(res.data);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t save your match alert."));
    }
    setBusy(false);
  };

  const on = !!alert?.alerts;
  const changed = on && (alert.min_score !== score || alert.frequency !== frequency);
  return (
    <div className="match-alert mt-2 text-sm" aria-label="Match alert" role="group">
      <p>
        {on
          ? `Match alert on: new jobs that match your profile at ${alert.min_score}% or more, ${alert.frequency}.`
          : "Get an alert when new jobs match your profile."}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <select
          aria-label="Minimum match"
          className={inputCls + " w-auto"}
          value={score}
          onChange={(e) => setScore(Number(e.target.value))}
        >
          {SCORES.map((s) => (
            <option key={s} value={s}>
              {s}% or more
            </option>
          ))}
        </select>
        <select
          aria-label="How often"
          className={inputCls + " w-auto"}
          value={frequency}
          onChange={(e) => setFrequency(e.target.value as "daily" | "weekly")}
        >
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
        </select>
        {changed && (
          <Btn type="button" sm disabled={busy} onClick={() => save(true)}>
            Save
          </Btn>
        )}
        <Btn type="button" sm v={on ? "outline" : "primary"} disabled={busy} onClick={() => save(!on)}>
          {on ? "Turn off" : "Turn on"}
        </Btn>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
