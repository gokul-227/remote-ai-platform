"use client";

// The topics a member follows: posts and articles on them come first in "For you".
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "./live";
import { Btn } from "./rap_kit";

const MAX = 30;

export function FeedTopics({ onSaved }: { onSaved: () => void }) {
  const q = useApi<{ topics: string[] }>("/social/topics");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const topics = q.data?.topics ?? [];
  const save = async (next: string[]) => {
    setBusy(true);
    setError("");
    try {
      await api.put("/social/topics", { topics: next });
      setText("");
      q.reload();
      onSaved();
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t save your topics."));
    }
    setBusy(false);
  };
  if (!q.data) return null;
  return (
    <section className="rap-panel mb-4 p-4" aria-label="Topics you follow">
      <h3 className="text-base font-semibold">Topics you follow</h3>
      <p className="text-sm text-slate-600">
        {topics.length
          ? "Posts and articles about these come first in your feed."
          : "Add a topic, such as design or python, to see more of it. Until then we use the skills on your profile."}
      </p>
      {topics.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {topics.map((t) => (
            <li key={t}>
              <button
                type="button"
                className="min-h-9 rounded-full bg-slate-100 px-3 text-sm"
                aria-label={`Stop following ${t}`}
                disabled={busy}
                onClick={() => void save(topics.filter((x) => x !== t))}
              >
                #{t} <span aria-hidden>×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {topics.length < MAX && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const added = text
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
            if (added.length) void save([...topics, ...added].slice(0, MAX));
          }}
        >
          <input
            className="h-10 min-w-0 flex-1 rounded-full bg-slate-100 px-4 text-sm"
            aria-label="Topic to follow"
            placeholder="For example: design, python"
            maxLength={200}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Btn disabled={busy || !text.trim()}>Follow</Btn>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
