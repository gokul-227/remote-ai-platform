"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { At, Badge, Chips, FilterBar, NoMatches, Section, State, errText, useFilter, useLoad, useSort } from "./kit";

interface Feed {
  id: string;
  label: string;
  url: string;
  category: string;
  enabled: boolean;
  last_fetched_at: string | null;
  last_new_items: number;
  consecutive_failures: number;
  last_error: string | null;
}

/** The outside news and article feeds behind "For you": their health, and a switch for each. */
export function NewsFeeds({ writable }: { writable: boolean }) {
  const [show, setShow] = useState<"all" | "failing">("all");
  const q = useLoad<Feed[]>(`/admin/feed/feeds?limit=1000${show === "failing" ? "&failing=true" : ""}`);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const f = useFilter(q.data, (x) => `${x.label} ${x.category} ${x.url} ${x.last_error ?? ""}`);
  const sort = useSort(f.shown, {
    label: (x) => x.label,
    category: (x) => x.category,
    fetched: (x) => x.last_fetched_at,
    items: (x) => x.last_new_items,
    failures: (x) => x.consecutive_failures,
  });
  const toggle = async (feed: Feed) => {
    setBusy(feed.id);
    setError("");
    try {
      await api(`/admin/feed/feeds/${feed.id}`, { method: "PATCH", json: { enabled: !feed.enabled } });
      q.reload();
    } catch (e) {
      setError(errText(e));
    }
    setBusy("");
  };
  return (
    <Section title="News feeds">
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <FilterBar
        label="Filter by name, topic or error"
        value={f.q}
        onChange={f.setQ}
        shown={f.shown.length}
        total={q.data?.length ?? 0}
        lead={
          <Chips
            label="Show feeds"
            value={show}
            onChange={setShow}
            options={[
              ["all", "All"],
              ["failing", "Failing"],
            ]}
          />
        }
      />
      <State
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.length === 0}
        retry={q.reload}
        emptyTitle={show === "failing" ? "No failing feeds" : "No feeds yet"}
        emptyHint="Outside feeds that supply articles to the member feed are listed here."
      />
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      {!!f.shown.length && (
        <div className="card">
          <table>
            <thead>
              <tr>
                {sort.th("label", "Feed")}
                {sort.th("category", "Topic")}
                <th>State</th>
                {sort.th("fetched", "Last read")}
                {sort.th("items", "New items", "num")}
                {sort.th("failures", "Failures in a row", "num")}
                <th>Last error</th>
                <th className="actions">Switch</th>
              </tr>
            </thead>
            <tbody>
              {sort.sorted.map((x) => (
                <tr key={x.id}>
                  <td>
                    <strong>{x.label}</strong>
                  </td>
                  <td>{x.category}</td>
                  <td>
                    <Badge status={x.enabled ? "ACTIVE" : "DISABLED"} />
                  </td>
                  <td className="time">{x.last_fetched_at ? <At iso={x.last_fetched_at} /> : "Never"}</td>
                  <td className="num">{x.last_new_items.toLocaleString()}</td>
                  <td className="num">{x.consecutive_failures}</td>
                  <td className="error">{x.last_error ?? ""}</td>
                  <td className="actions">
                    <button
                      className="btn"
                      disabled={!writable || busy === x.id}
                      aria-label={`${x.enabled ? "Turn off" : "Turn on"} ${x.label}`}
                      onClick={() => void toggle(x)}
                    >
                      {x.enabled ? "Turn off" : "Turn on"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}
