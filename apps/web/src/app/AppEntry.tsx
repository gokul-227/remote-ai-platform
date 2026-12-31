"use client";

import dynamic from "next/dynamic";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";

const FigmaApp = dynamic(() => import("@/figma/App"), { ssr: false });
const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  window.addEventListener("popstate", notify);
  return () => {
    window.removeEventListener("hashchange", notify);
    window.removeEventListener("popstate", notify);
  };
};
// The public skip link stays on the server-rendered home page.
const hasRoute = () => window.location.hash.length > 1 && window.location.hash !== "#main";
const serverRoute = () => false;

/** Preserve hash links and member sessions while serving useful public HTML. */
export function AppEntry({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const routed = useSyncExternalStore(subscribe, hasRoute, serverRoute);
  useEffect(() => {
    const redirect = () => {
      if (!loading && !user && /^#(help|terms|privacy|impressum)$/.test(location.hash))
        location.replace("/" + location.hash.slice(1));
    };
    redirect();
    window.addEventListener("hashchange", redirect);
    return () => window.removeEventListener("hashchange", redirect);
  }, [loading, user]);
  return routed || user ? <FigmaApp /> : children;
}
