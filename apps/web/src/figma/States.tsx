"use client";
/**
 * The one set of page states used everywhere (reference-ui-spec §3):
 * - LoadingState: shimmer skeleton rows plus an announced status line.
 * - ErrorState: alert card with a title, plain help text and "Try again" (never raw server text).
 * - EmptyState: icon in a soft circle, 17/600 title, 15px body (max 360px), one primary action
 *   and at most one secondary.
 */
import type { ReactNode } from "react";
import { Btn, Ic, cx } from "./rap_kit";
import { Art, artForIcon } from "@/components/Art";

export function LoadingState({ text = "Loading…", rows = 3, c = "" }: { text?: string; rows?: number; c?: string }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={cx("rap-st rap-st-loading", c)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="rap-st-skel-row" aria-hidden="true">
          <span className="rap-st-skel rap-st-skel-av" />
          <span className="rap-st-skel-lines">
            <span className="rap-st-skel rap-st-skel-l1" />
            <span className="rap-st-skel rap-st-skel-l2" />
          </span>
        </div>
      ))}
      <p className="rap-st-loading-text">{text}</p>
    </div>
  );
}

export function ErrorState({
  title = "We couldn’t load this right now",
  help = "Check your connection and try again.",
  onRetry,
  c = "",
}: {
  title?: string;
  help?: ReactNode;
  onRetry?: () => void;
  c?: string;
}) {
  return (
    <div role="alert" className={cx("rap-st rap-st-error", c)}>
      <span className="rap-st-icon rap-st-icon-error" aria-hidden="true">
        <Ic n="flag" s={22} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="rap-st-title">{title}</p>
        {help && <p className="rap-st-text">{help}</p>}
      </div>
      {onRetry && (
        <Btn v="gray" sm icon="repost" onClick={onRetry}>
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
  secondary,
  c = "",
}: {
  icon: string;
  title: string;
  text?: ReactNode;
  action?: ReactNode;
  secondary?: ReactNode;
  c?: string;
}) {
  return (
    <div className={cx("rap-st rap-st-empty", c)}>
      <Art name={artForIcon(icon)} className="rap-empty-art" />
      <h2 className="rap-st-title">{title}</h2>
      {text && <p className="rap-st-text">{text}</p>}
      {(action || secondary) && (
        <div className="rap-st-actions">
          {action}
          {secondary}
        </div>
      )}
    </div>
  );
}
