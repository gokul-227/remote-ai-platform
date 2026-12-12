import type { ReactNode } from "react";
import { Btn, Ic } from "./rap_kit";

/* Shared loading / error / empty states for the Network and Messages screens,
   so every list reads the same way: a live status line while loading, an
   alert with a retry when a request fails, and an empty state that always
   offers the next step. */

export function LoadingState({ text = "Loading…", c = "" }: { text?: string; c?: string }) {
  return (
    <div role="status" aria-live="polite" className={`rap-state rap-state-loading ${c}`}>
      <span className="rap-state-spinner" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

export function ErrorState({
  text = "We couldn’t load this right now.",
  retry,
  c = "",
}: {
  text?: string;
  retry?: () => void;
  c?: string;
}) {
  return (
    <div role="alert" className={`rap-state rap-state-error ${c}`}>
      <Ic n="flag" s={20} />
      <span className="flex-1">{text}</span>
      {retry && (
        <Btn v="line" sm onClick={retry}>
          Try again
        </Btn>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
  c = "",
}: {
  icon: string;
  title: string;
  text?: ReactNode;
  action?: ReactNode;
  c?: string;
}) {
  return (
    <div className={`v2-empty rap-state-empty ${c}`}>
      <Ic n={icon} s={32} c="mx-auto text-slate-400" />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {action && <div className="rap-state-action">{action}</div>}
    </div>
  );
}
