"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

/**
 * Last-resort error page when the root layout itself fails. Reports the crash
 * to Sentry (a no-op without a DSN) and offers a retry. It replaces the root
 * layout, so it brings its own <html> and <body> and only inline styles.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "48px 24px", textAlign: "center" }}>
        <h1 style={{ fontSize: 22, marginBottom: 8 }}>Something went wrong</h1>
        <p style={{ color: "#65676b", marginBottom: 24 }}>
          Please try again. If it keeps happening, write to contact@remoteaiplatform.com.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          style={{
            background: "#1B6EF3",
            color: "#fff",
            border: 0,
            borderRadius: 8,
            padding: "10px 20px",
            fontWeight: 600,
          }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
