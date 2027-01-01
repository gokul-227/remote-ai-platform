"use client";

import { useAuth } from "@/lib/auth";

const focus = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sky";

/** Public header auth area: "Log in / Create account" for visitors, avatar + "Open app" once signed in. */
export function PubAuth() {
  const { user, loading } = useAuth();
  if (user && !loading) {
    const name = user.full_name || user.email || "You";
    const initials =
      name
        .split(/[\s@.]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase())
        .join("") || "?";
    return (
      <div className="rap-pub-auth">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/#home" className={`rap-pub-join ${focus}`}>
          Open app
        </a>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/#profile"
          aria-label={`Your profile (${name})`}
          title={name}
          className={`rap-pub-me ${focus}`}
        >
          {initials}
        </a>
      </div>
    );
  }
  return (
    <div className="rap-pub-auth">
      {/* Native hash navigation notifies AppEntry; Next Link pushState does not emit hashchange. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/#login" className={`rap-pub-signin ${focus}`}>
        Log in
      </a>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/#register" className={`rap-pub-join ${focus}`}>
        Create account
      </a>
    </div>
  );
}
