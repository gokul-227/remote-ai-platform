"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/browser";

/**
 * Browser error reporting for the staff console (Sentry). A no-op when
 * NEXT_PUBLIC_SENTRY_DSN is unset, so local builds and tests send nothing.
 * No PII: no IPs or cookies, and query strings are dropped from reported URLs
 * because staff screens can carry user ids and search terms.
 */
export function ErrorReporting() {
  useEffect(() => {
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
    if (!dsn || Sentry.getClient()) return;
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_DEPLOY_ENV || "unknown",
      release: process.env.NEXT_PUBLIC_BUILD_SHA,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      beforeSend(event) {
        if (event.request?.url) event.request.url = event.request.url.split("?")[0];
        return event;
      },
    });
  }, []);
  return null;
}
