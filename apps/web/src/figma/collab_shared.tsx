import type { ReactNode } from "react";
import { ErrorState } from "./NetworkStates";
import { safeHref } from "./live";
import { Art, artForIcon } from "@/components/Art";

export function Page({
  title,
  sub,
  action,
  children,
}: {
  title: string;
  sub: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="v2-page">
      <header className="v2-page-head">
        <div>
          <h1>{title}</h1>
          <p>{sub}</p>
        </div>
        {action}
      </header>
      {children}
    </div>
  );
}

export function Empty({
  icon,
  title,
  text,
  action,
}: {
  icon: string;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="v2-empty">
      <Art name={artForIcon(icon)} className="rap-empty-art" />
      <h3>{title}</h3>
      <p>{text}</p>
      {action && <div className="rap-state-action">{action}</div>}
    </div>
  );
}

export function Failed({ retry }: { retry: () => void }) {
  return <ErrorState retry={retry} />;
}

export const fmt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const human = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

export function openExternal(url: string | undefined) {
  const href = safeHref(url);
  if (href) window.open(href, "_blank", "noopener,noreferrer");
}
