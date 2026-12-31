"use client";

// Interview scorecards and team notes (RAP-F-052): private to the hiring organisation. Each teammate
// keeps one scorecard per interview (criteria rated 1–5, a recommendation, notes) and sees everyone's.
import { useCallback, useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn } from "./rap_kit";
import type { Interview } from "./Interviews";
import { displayName } from "./live";

type Rating = { criterion: string; score: number };
type Card = {
  id: string;
  meeting_id: string;
  meeting_title: string;
  meeting_starts_at: string;
  author_name: string | null;
  mine: boolean;
  ratings: Rating[];
  recommendation: string | null;
  notes: string | null;
};
type Note = { id: string; author_name: string | null; mine: boolean; body: string; created_at: string };

export const DEFAULT_CRITERIA = ["Skills for the role", "Communication", "Problem solving", "Collaboration"];
export const RECOMMENDATIONS: Record<string, string> = {
  strong_yes: "Strong yes",
  yes: "Yes",
  no: "No",
  strong_no: "Strong no",
};

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function ScorecardForm({ meeting, existing, onSaved }: { meeting: Interview; existing?: Card; onSaved: () => void }) {
  const [ratings, setRatings] = useState<Rating[]>(
    existing?.ratings ?? DEFAULT_CRITERIA.map((criterion) => ({ criterion, score: 3 })),
  );
  const [recommendation, setRecommendation] = useState(existing?.recommendation ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.put(`/applications/interviews/${encodeURIComponent(meeting.id)}/scorecard`, {
        ratings,
        recommendation: recommendation || null,
        notes: notes.trim() || null,
      });
      onSaved();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t save the scorecard."));
    }
    setBusy(false);
  };
  return (
    <fieldset className="mt-2 space-y-1 rounded border border-slate-200 p-2 text-xs">
      <legend className="font-semibold">Your scorecard: {meeting.title}</legend>
      {ratings.map((r, i) => (
        <label key={r.criterion} className="flex items-center justify-between gap-2">
          <span>{r.criterion}</span>
          <select
            className="rounded border border-slate-300 p-1"
            value={r.score}
            onChange={(e) => setRatings((rs) => rs.map((x, j) => (j === i ? { ...x, score: Number(e.target.value) } : x)))}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label className="block">
        Recommendation
        <select
          className="block w-full rounded border border-slate-300 p-1"
          value={recommendation}
          onChange={(e) => setRecommendation(e.target.value)}
        >
          <option value="">No recommendation yet</option>
          {Object.entries(RECOMMENDATIONS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Notes
        <textarea className="block w-full rounded border border-slate-300 p-1" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <Btn type="button" sm v="primary" disabled={busy} onClick={save}>
        {busy ? "Saving…" : "Save scorecard"}
      </Btn>
    </fieldset>
  );
}

export function TeamAssessment({ applicationId }: { applicationId: string }) {
  const base = `/applications/${encodeURIComponent(applicationId)}`;
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    Promise.all([api.get<Interview[]>(`${base}/interviews`), api.get<Card[]>(`${base}/scorecards`), api.get<Note[]>(`${base}/notes`)])
      .then(([i, c, n]) => {
        setInterviews(Array.isArray(i.data) ? i.data : []);
        setCards(Array.isArray(c.data) ? c.data : []);
        setNotes(Array.isArray(n.data) ? n.data : []);
        setError(null);
      })
      .catch((e) => setError(extractErrorMessage(e, "We couldn’t load the team’s assessment.")));
  }, [base]);
  useEffect(load, [load]);

  const addNote = async () => {
    if (!draft.trim()) return;
    try {
      await api.post(`${base}/notes`, { body: draft.trim() });
      setDraft("");
      load();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t add the note."));
    }
  };
  const removeNote = async (id: string) => {
    try {
      await api.delete(`/applications/notes/${encodeURIComponent(id)}`);
      load();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t remove the note."));
    }
  };

  return (
    <div className="mt-2 border-t border-slate-200 pt-2 text-xs" data-testid="team-assessment">
      <p className="text-slate-600">Only your organisation sees scorecards and notes.</p>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {cards === null && !error && <p>Loading…</p>}
      {cards !== null && (
        <>
          <h4 className="mt-2 font-semibold">Scorecards</h4>
          {interviews.length === 0 && <p>Schedule an interview to score it.</p>}
          {interviews.map((m) => {
            const forMeeting = cards.filter((c) => c.meeting_id === m.id);
            const mine = forMeeting.find((c) => c.mine);
            return (
              <div key={m.id} className="mt-1">
                <p>
                  <b>{m.title}</b> · {when(m.starts_at)}
                </p>
                <ul className="ml-3 list-disc">
                  {forMeeting.map((c) => (
                    <li key={c.id}>
                      {c.mine ? "You" : displayName(c.author_name ?? "")}:{" "}
                      {c.ratings.map((r) => `${r.criterion} ${r.score}/5`).join(", ")}
                      {c.recommendation && ` · ${RECOMMENDATIONS[c.recommendation] ?? c.recommendation}`}
                      {c.notes && <span className="block text-slate-600">{c.notes}</span>}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="text-xs font-semibold text-link"
                  aria-expanded={editing === m.id}
                  onClick={() => setEditing(editing === m.id ? null : m.id)}
                >
                  {mine ? "Edit your scorecard" : "Add your scorecard"}
                </button>
                {editing === m.id && (
                  <ScorecardForm
                    meeting={m}
                    existing={mine}
                    onSaved={() => {
                      setEditing(null);
                      load();
                    }}
                  />
                )}
              </div>
            );
          })}
          <h4 className="mt-3 font-semibold">Team notes</h4>
          <ul className="space-y-1">
            {notes.map((n) => (
              <li key={n.id}>
                <span className="text-slate-600">{n.mine ? "You" : displayName(n.author_name ?? "")}:</span> {n.body}
                {n.mine && (
                  <button type="button" className="ml-2 text-link" onClick={() => removeNote(n.id)} aria-label="Remove your note">
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
          <textarea
            className="mt-1 block w-full rounded border border-slate-300 p-1"
            rows={2}
            aria-label="New team note"
            placeholder="Add a note for your team"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Btn type="button" sm v="outline" c="mt-1" onClick={addNote}>
            Add note
          </Btn>
        </>
      )}
    </div>
  );
}
