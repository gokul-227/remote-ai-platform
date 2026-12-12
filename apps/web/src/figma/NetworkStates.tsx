import type { ReactNode } from "react";
import { EmptyState as KitEmpty, ErrorState as KitError, LoadingState as KitLoading } from "./States";

/* Network and Messages states: thin adapters over the one shared set in States.tsx. */
export function LoadingState({ text = "Loading…", c = "" }: { text?: string; c?: string }) {
  return <KitLoading text={text} c={c} />;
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
  return <KitError title={text} help={null} onRetry={retry} c={c} />;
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
  return <KitEmpty icon={icon} title={title} text={text} action={action} c={c} />;
}
