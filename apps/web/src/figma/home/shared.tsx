import type { ArtName } from "@/components/Art";
import { OrgSetup, needsOrganisation } from "../OrgSetup";
import { ErrorState, LoadingState } from "../States";
import { goRoute } from "../live";
import { Ic, Btn, Card, cx, PageHeader, TitleBand } from "../rap_kit";
import { Art, artForIcon } from "@/components/Art";

// Helpers shared by the home, jobs and hiring screens (split from rap_home.tsx, RAP-F-002).
export const openJob = (id: string) => {
  localStorage.setItem("rap-selected-job", id);
  goRoute("jobs");
};

export const visit = (page: string) => {
  goRoute(page);
};
export function Empty({
  text = "No results yet",
  body = "Browse open roles and save the ones you want to come back to.",
  action = "Explore jobs",
  to = "jobs",
  icon = "bookmark",
  onAction,
}: {
  icon?: string;
  text?: string;
  body?: string;
  action?: string;
  to?: string;
  /** Overrides navigation (e.g. "Show all matches"). */
  onAction?: () => void;
}) {
  return (
    <Card c="rap-jx-state">
      <div className="v2-empty">
        <Art name={artForIcon(icon)} className="rap-empty-art" />
        <h2>{text}</h2>
        <p>{body}</p>
        <Btn c="mt-4" onClick={onAction ?? (() => visit(to))}>
          {action}
        </Btn>
      </div>
    </Card>
  );
}

/** Load failure with a retry: the one error state used across the Jobs screens. */
export function LoadError({ what, onRetry, error }: { what: string; onRetry: () => void; error?: unknown }) {
  if (needsOrganisation(error)) return <OrgSetup what="Jobs and applicants" />;
  return <ErrorState title={`We couldn’t load ${what}`} onRetry={onRetry} />;
}

/** Loading state announced to screen readers. */
export function Loading({ text }: { text: string }) {
  return <LoadingState text={text} />;
}

export function Page({
  title,
  sub,
  act,
  children,
  w,
  art,
  tone,
  head,
}: {
  title: string;
  sub?: string;
  act?: any;
  children: any;
  w?: string;
  art?: ArtName;
  /** A bold title band instead of the plain head. */
  tone?: "blue" | "violet" | "green" | "orange" | "pink" | "teal";
  head?: any;
}) {
  return (
    <div className="rap-jx-page">
      <div className={cx("mx-auto", w || "max-w-[1200px]")}>
        {tone ? (
          <TitleBand title={title} tone={tone === "blue" ? undefined : tone} art={art ?? "hiring"} action={act} />
        ) : (
          <PageHeader title={title} sub={sub} actions={act} art={art}>
            {head}
          </PageHeader>
        )}
        {children}
      </div>
    </div>
  );
}
export function Stat({ l, v, d, i }: { l: string; v: string; d?: string; i: string }) {
  return (
    <Card c="rap-kpi rounded-xl">
      <div className="flex items-center justify-between text-slate-500">
        <span className="text-sm">{l}</span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-link">
          <Ic n={i} s={16} />
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold text-slate-900">{v}</p>
      {d && <p className="text-xs font-semibold text-emerald-600">{d}</p>}
    </Card>
  );
}
