"use client";
// RAP-F-088: the member's private calendar feed. One ICS link that any calendar app can subscribe to
// (meetings, interviews and events they are going to). The link is shown once, when made; making a
// new one or turning the feed off stops the old link at once.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn } from "./rap_kit";
import { sure } from "./sure";

interface FeedStatus {
  active: boolean;
  created_at?: string | null;
  last_used_at?: string | null;
  url?: string;
}

export function CalendarFeed() {
  const [status, setStatus] = useState<FeedStatus | null>(null);
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .get<FeedStatus>("/calendar/feed")
      .then(({ data }) => live && setStatus({ active: !!data?.active, last_used_at: data?.last_used_at ?? null }))
      .catch(() => live && setMessage("Couldn’t load your calendar feed."));
    return () => {
      live = false;
    };
  }, []);

  const make = async () => {
    if (status?.active && !(await sure("Make a new link?", "Make new link", "The old link stops working in every calendar that uses it."))) return;
    setBusy(true);
    try {
      const { data } = await api.post<FeedStatus>("/calendar/feed");
      setStatus({ active: true, last_used_at: null });
      setUrl(data.url ?? "");
      try {
        await navigator.clipboard.writeText(data.url ?? "");
        setMessage("Link copied. Add it to your calendar app as a subscription; it is shown only now.");
      } catch {
        setMessage("Copy this link now and add it to your calendar app; it is shown only once.");
      }
    } catch (e) {
      setMessage(extractErrorMessage(e, "Couldn’t make a calendar link."));
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    if (!(await sure("Turn off the calendar feed?", "Turn off", "Calendars that use the link stop updating."))) return;
    setBusy(true);
    try {
      await api.delete("/calendar/feed");
      setStatus({ active: false });
      setUrl("");
      setMessage("Calendar feed turned off.");
    } catch (e) {
      setMessage(extractErrorMessage(e, "Couldn’t turn off the calendar feed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rap-mtg-feed" aria-label="Calendar feed">
      <h2>Calendar feed</h2>
      <p>
        Subscribe from any calendar app to see your meetings, interviews and the events you are going to. Keep the
        link private: anyone with it can see those times and titles.
      </p>
      {status?.active && !url && (
        <p>
          Feed on{status.last_used_at ? `, last read by a calendar ${new Date(status.last_used_at).toLocaleString()}` : ", not read yet"}.
        </p>
      )}
      {url && <input readOnly aria-label="Calendar feed link" value={url} onFocus={(e) => e.currentTarget.select()} />}
      <div className="flex flex-wrap gap-2">
        <Btn sm v="gray" disabled={busy || status === null} onClick={() => void make()}>
          {status?.active ? "Make a new link" : "Copy calendar link"}
        </Btn>
        {status?.active && (
          <Btn sm v="gray" disabled={busy} onClick={() => void turnOff()}>
            Turn off
          </Btn>
        )}
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
