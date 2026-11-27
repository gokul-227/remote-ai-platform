"use client";

import { useAuth } from "@/lib/auth";

const focus = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sky";

/** Public header auth area: "Join now / Sign in" for visitors, avatar + "Open app" once signed in. */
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
      <div className="rap-pub-auth flex items-center gap-3 text-sm font-semibold">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/#home" className={`rap-pub-join ${focus}`}>
          Open app
        </a>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/#profile"
          aria-label={`Your profile (${name})`}
          title={name}
          className={`flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-bold text-white ${focus}`}
        >
          {initials}
        </a>
      </div>
    );
  }
  return (
    <div className="rap-pub-auth flex items-center gap-4 text-sm font-semibold">
      {/* Native hash navigation notifies AppEntry; Next Link pushState does not emit hashchange. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/#register" className={`rap-pub-join ${focus}`}>
        Join now
      </a>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/#login" className={`rap-pub-signin ${focus}`}>
        Sign in
      </a>
    </div>
  );
}
