import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Extension } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import api from "@/lib/api";
import { useAuth } from "@/lib/auth";

/* Live collaborator cursors for Docs and Sheets, over the existing presence
   heartbeat (short polling, no extra service). Each client posts its caret or
   active cell every few seconds and receives everyone else's. Share-link
   tokens are remembered per document and sent as X-Document-Link. */

export interface Cursor {
  anchor?: number;
  head?: number;
  cell?: string;
  sheet?: string;
}
export interface Collaborator {
  user_id: string;
  name: string | null;
  cursor: Cursor | null;
  is_me: boolean;
}

/** Colours come from the design-token palette, so they follow light/dark themes. */
export const COLLAB_COLORS = [
  "var(--rap-primary)",
  "var(--rap-accent)",
  "var(--rap-success)",
  "var(--rap-warning)",
  "var(--rap-danger)",
  "var(--rap-primary-2)",
];

export function collabColor(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  return COLLAB_COLORS[h % COLLAB_COLORS.length];
}

// ── Share-link tokens ────────────────────────────────────────────────────────
const LINK_KEY = "rap-doc-links";
const PENDING_LINK_KEY = "rap-pending-doc-link";
export function rememberPendingDocLink(token: string): boolean {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) return false;
  try {
    sessionStorage.setItem(PENDING_LINK_KEY, token);
    return true;
  } catch {
    return false;
  }
}
export function takePendingDocLink(): string | null {
  try {
    const token = sessionStorage.getItem(PENDING_LINK_KEY);
    sessionStorage.removeItem(PENDING_LINK_KEY);
    return token && /^[A-Za-z0-9_-]{16,128}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}
function readLinks(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(LINK_KEY) || "{}");
  } catch {
    return {};
  }
}
export function rememberDocLink(docId: string, token: string) {
  try {
    sessionStorage.setItem(LINK_KEY, JSON.stringify({ ...readLinks(), [docId]: token }));
  } catch {
    /* storage unavailable: the link works for this page only */
  }
}
/** The link token to send for a request URL, if the URL targets a document opened by link. */
export function linkFor(url: string | undefined): string | undefined {
  const m = /^\/?documents\/([0-9a-f-]{36})(?:[/?]|$)/.exec(url ?? "");
  return m ? readLinks()[m[1]] : undefined;
}
/** "#docs?link=TOKEN" → TOKEN. */
export function linkFromHash(hash: string): string | null {
  const q = hash.split("?")[1];
  return q ? new URLSearchParams(q).get("link") : null;
}
export function shareUrl(token: string): string {
  return `${window.location.origin}/#docs?link=${encodeURIComponent(token)}`;
}

let installed = false;
export function installLinkHeader() {
  if (installed) return;
  installed = true;
  api.interceptors?.request.use((config) => {
    const token = linkFor(config.url);
    if (token && config.headers) config.headers["X-Document-Link"] = token;
    return config;
  });
}

// ── Presence polling ─────────────────────────────────────────────────────────
export const POLL_MS = 3000;

export function useCollabPresence(docId: string) {
  const { user } = useAuth();
  const identity = JSON.stringify([docId, user?.id ?? null, linkFor(`/documents/${docId}`)]);
  const cursor = useRef<{ identity: string; value: Cursor | null } | null>(null);
  const [snapshot, setSnapshot] = useState<{
    identity: string;
    members: Collaborator[];
    version: number | null;
    available: boolean | null;
  } | null>(null);
  useEffect(() => {
    let alive = true;
    let inFlight = false;
    const beat = async () => {
      if (inFlight) return;
      if (typeof document !== "undefined" && document.hidden) return;
      inFlight = true;
      try {
        const { data } = await api.post(`/documents/${docId}/presence`, {
          cursor: cursor.current?.identity === identity ? cursor.current.value : null,
        });
        if (!alive || document.hidden) return;
        setSnapshot({
          identity,
          members: (Array.isArray(data?.members) ? data.members : []).filter(
            (m: Collaborator) => typeof m?.user_id === "string",
          ),
          version: typeof data?.version === "number" ? data.version : null,
          available: true,
        });
      } catch {
        if (alive) setSnapshot({ identity, members: [], version: null, available: false });
      } finally {
        inFlight = false;
      }
    };
    const onVisibility = () => {
      if (document.hidden) setSnapshot({ identity, members: [], version: null, available: null });
      else void beat();
    };
    document.addEventListener("visibilitychange", onVisibility);
    void beat();
    const timer = window.setInterval(beat, POLL_MS);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [docId, identity]);
  const setCursor = useCallback(
    (c: Cursor | null) => {
      cursor.current = { identity, value: c };
    },
    [identity],
  );
  const members = useMemo(() => (snapshot?.identity === identity ? snapshot.members : []), [snapshot, identity]);
  const others = useMemo(() => members.filter((m) => !m.is_me), [members]);
  const version = snapshot?.identity === identity ? snapshot.version : null;
  const available = snapshot?.identity === identity ? snapshot.available : null;
  return { members, others, version, available, setCursor };
}

export const CollabContext = createContext<{ others: Collaborator[]; setCursor: (c: Cursor | null) => void }>({
  others: [],
  setCursor: () => {},
});
export const useCollab = () => useContext(CollabContext);

// ── Docs: remote carets and selections as ProseMirror decorations ────────────
const cursorsKey = new PluginKey<DecorationSet>("rapRemoteCursors");

export function remoteDecorations(
  doc: { content: { size: number } },
  others: Collaborator[],
): { from: number; to: number; color: string; name: string; id: string }[] {
  const max = doc.content.size;
  const clamp = (n: number) => Math.max(0, Math.min(max, n));
  return others
    .filter((o) => o.cursor && typeof o.cursor.head === "number")
    .map((o) => {
      const a = clamp(o.cursor!.anchor ?? o.cursor!.head!);
      const h = clamp(o.cursor!.head!);
      return {
        from: Math.min(a, h),
        to: Math.max(a, h),
        color: collabColor(o.user_id),
        name: o.name || "Member",
        id: o.user_id,
      };
    });
}

export const RemoteCursors = Extension.create({
  name: "rapRemoteCursors",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: cursorsKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const others = tr.getMeta(cursorsKey) as Collaborator[] | undefined;
            if (!others) return old.map(tr.mapping, tr.doc);
            const decos: Decoration[] = [];
            for (const r of remoteDecorations(tr.doc, others)) {
              if (r.to > r.from)
                decos.push(
                  Decoration.inline(r.from, r.to, {
                    class: "rap-remote-selection",
                    style: `background: color-mix(in srgb, ${r.color} 22%, transparent)`,
                  }),
                );
              decos.push(
                Decoration.widget(
                  r.to,
                  () => {
                    const caret = document.createElement("span");
                    caret.className = "rap-remote-caret";
                    caret.style.borderColor = r.color;
                    caret.setAttribute("aria-label", `${r.name}’s cursor`);
                    const tag = document.createElement("span");
                    tag.className = "rap-remote-caret-name";
                    // The stylesheet darkens or lightens it so the name stays readable in both themes.
                    tag.style.setProperty("--who", r.color);
                    tag.textContent = r.name;
                    caret.appendChild(tag);
                    return caret;
                  },
                  { key: `${r.id}:${r.to}:${r.name}`, side: 1 },
                ),
              );
            }
            return DecorationSet.create(tr.doc, decos);
          },
        },
        props: {
          decorations(state) {
            return cursorsKey.getState(state);
          },
        },
      }),
    ];
  },
});
export { cursorsKey };
