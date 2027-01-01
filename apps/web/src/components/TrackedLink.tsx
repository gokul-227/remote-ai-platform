"use client";

import type { ReactNode } from "react";
import { track, type EventProperties, type FunnelEvent } from "@/lib/analytics";
import { rememberReturnTo } from "@/lib/returnTo";

/** A plain link that records a first-party funnel event on click (and, for sign-up links, where to return). */
export function TrackedLink({
  href,
  event,
  properties = {},
  returnTo,
  className,
  children,
  testId,
}: {
  href: string;
  event: FunnelEvent;
  properties?: EventProperties<FunnelEvent>;
  returnTo?: string;
  className?: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <a
      href={href}
      className={className}
      data-testid={testId}
      onClick={() => {
        if (returnTo) rememberReturnTo(returnTo);
        track(event, properties);
      }}
    >
      {children}
    </a>
  );
}
