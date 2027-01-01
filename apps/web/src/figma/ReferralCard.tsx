import { Photo } from "@/components/Photo";
import { useState, useEffect } from "react";
import { ShareSheet } from "@/components/ShareSheet";
import { useApi } from "./live";

type Page = { code: string; total: number; names: string[] };
export function ReferralCard({ list = false }: { list?: boolean }) {
  const [skip, setSkip] = useState(0);
  const { data, error, reload } = useApi<Page>("/auth/me/referrals", { skip });
  return (
    <section className={list ? "my-4 rounded-2xl border border-slate-200 bg-surface p-4 shadow-sm" : "rap-invite"}>
      {!list && <Photo name="handshake" sizes="1100px" />}
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <svg className="shrink-0" width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
          <rect width="36" height="36" rx="12" fill="#3654d4" />
          <circle cx="13" cy="12" r="5" fill="#fff" />
          <path d="M5 27a8 8 0 0 1 16 0" fill="#fff" />
          <path d="M26 12v10m-5-5h10" stroke="#90ffda" strokeWidth="3" />
        </svg>
        Invite colleagues
      </h2>
      {!!error ? (
        <button onClick={reload}>Retry loading your invite link</button>
      ) : data?.code ? (
        <>
          <p className="my-2 text-sm">
            Bring the people you like working with.
          </p>
          <ShareSheet path={"/join?ref=" + data.code} summary="Join me on Remote AI Platform" label="Share invite" />
          {list && (
            <>
              <h3 className="mt-3 font-bold">People you invited ({data.total})</h3>
              {data.total === 0 && <p>New members who join through your link will appear here.</p>}
              <ul>
                {data.names.map((name, i) => (
                  <li className="break-words border-b border-slate-200 py-2" key={i}>
                    {name}
                  </li>
                ))}
              </ul>
              <div className="flex gap-3 text-link">
                {skip > 0 && <button onClick={() => setSkip(skip - 20)}>Previous invites</button>}
                {skip + 20 < data.total && <button onClick={() => setSkip(skip + 20)}>More invites</button>}
              </div>
            </>
          )}
        </>
      ) : (
        <span role="status">Loading your invite link…</span>
      )}
    </section>
  );
}

export function InvitePrompt() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    // A gentle nudge, not a blocker: once per session, gone on navigation, Escape or after 15 seconds.
    const open = () => {
      try {
        if (sessionStorage.getItem("rap-invite-prompt")) return;
        sessionStorage.setItem("rap-invite-prompt", "1");
      } catch {}
      setVisible(true);
    };
    const close = () => setVisible(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("rap:invite", open);
    window.addEventListener("hashchange", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("rap:invite", open);
      window.removeEventListener("hashchange", close);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  useEffect(() => {
    if (!visible) return;
    const t = window.setTimeout(() => setVisible(false), 15000);
    return () => window.clearTimeout(t);
  }, [visible]);
  return visible ? (
    <aside
      className="rap-invite-pop fixed right-4 bottom-24 z-50 max-h-[45vh] w-[min(360px,calc(100vw-32px))] overflow-auto rounded-2xl bg-surface px-3 shadow-xl"
      aria-label="Invite colleagues"
    >
      <button className="float-right mt-5 mr-2 p-2 text-sm font-bold" onClick={() => setVisible(false)}>
        Dismiss
      </button>
      <ReferralCard />
    </aside>
  ) : null;
}
