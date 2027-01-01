/** When an event is, in words a person would use, and the file that puts it in any calendar app. */
export type Timed = {
  id: string;
  title: string;
  starts_at: string;
  ends_at?: string | null;
  location?: string | null;
  online_url?: string | null;
  description?: string | null;
};

const DAY = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "On now", "Today", "Tomorrow", "In 3 days", or "Finished". */
export function countdown(e: Pick<Timed, "starts_at" | "ends_at">, now = new Date()): string {
  const start = new Date(e.starts_at);
  const end = e.ends_at ? new Date(e.ends_at) : start;
  if (end < now) return "Finished";
  if (start <= now) return "On now";
  const days = Math.round((midnight(start) - midnight(now)) / DAY);
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
const text = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/([,;])/g, "\\$1")
    .replace(/\r?\n/g, "\\n");
/** Lines longer than 75 bytes are folded, as the calendar format asks; never inside a character. */
const fold = (line: string) => {
  const bytes = new TextEncoder();
  let out = "";
  let room = 73;
  for (const c of line) {
    const n = bytes.encode(c).length;
    if (n > room) {
      out += "\r\n ";
      room = 73;
    }
    out += c;
    room -= n;
  }
  return out;
};

export function icsFile(e: Timed, page: string, now = new Date()): string {
  const start = new Date(e.starts_at);
  const end = e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 3_600_000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Remote AI Platform//Events//EN",
    "BEGIN:VEVENT",
    `UID:${e.id}@remoteaiplatform.com`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(e.title)}`,
    `LOCATION:${text(e.location || e.online_url || "Online")}`,
    `DESCRIPTION:${text([e.description, e.online_url, page].filter(Boolean).join("\n"))}`,
    `URL:${page}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}

export function saveToCalendar(e: Timed) {
  const url = URL.createObjectURL(
    new Blob([icsFile(e, `${window.location.origin}/#events/${e.id}`)], { type: "text/calendar;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${
    e.title
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "event"
  }.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
