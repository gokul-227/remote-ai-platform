"use client";
import { useEffect, useRef, useState } from "react";
import { Btn, Ic } from "./rap_kit";

type Question = { ask: string; yes: string; note?: string; calm?: boolean; answer: (ok: boolean) => void };
let show: ((q: Question) => void) | null = null;

/** Ask before something that matters. Resolves to true only when the person presses the named button. */
export function sure(ask: string, yes: string, note?: string, calm = false): Promise<boolean> {
  // Without the window on the page (single screens in tests, a crash page) the browser asks instead.
  if (!show) return Promise.resolve(window.confirm(note ? `${ask} ${note}` : ask));
  return new Promise((answer) => show!({ ask, yes, note, calm, answer }));
}

/** The one question window, mounted once around the app. */
export function SureHost() {
  const [q, setQ] = useState<Question | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  const open = useRef<Question | null>(null);
  const settle = (ok: boolean) => {
    open.current?.answer(ok);
    open.current = null;
    setQ(null);
  };
  useEffect(() => {
    const ask = (next: Question) => {
      open.current?.answer(false);
      open.current = next;
      setQ(next);
    };
    show = ask;
    return () => {
      if (show === ask) show = null;
      open.current?.answer(false);
      open.current = null;
    };
  }, []);
  useEffect(() => {
    if (q && !box.current?.open) box.current?.showModal();
  }, [q]);
  if (!q) return null;
  return (
    <dialog
      ref={box}
      className="rap-sure"
      data-calm={q.calm || undefined}
      aria-labelledby="rap-sure-ask"
      aria-describedby={q.note ? "rap-sure-note" : undefined}
      onCancel={(e) => {
        e.preventDefault();
        settle(false);
      }}
      // Keys stay here, so Escape does not also close a window underneath.
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.target === e.currentTarget && settle(false)}
    >
      <div>
        <span aria-hidden>
          <Ic n={q.calm ? "spark" : "flag"} s={34} />
        </span>
        <h2 id="rap-sure-ask">{q.ask}</h2>
        {q.note && <p id="rap-sure-note">{q.note}</p>}
        <Btn v={q.calm ? undefined : "danger"} onClick={() => settle(true)}>
          {q.yes}
        </Btn>
        <Btn v="gray" onClick={() => settle(false)}>
          Keep as it is
        </Btn>
      </div>
    </dialog>
  );
}
