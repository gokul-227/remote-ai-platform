"use client";

import { useEffect } from "react";
import { trackAnonymous } from "./analytics";
import { captureAttribution, pageCategory, referrerType } from "./attribution";

/**
 * One `landing_viewed` per browser visit (tab session): the entry page's category and where
 * the visit came from, with no visitor id, no URL and no cookie. Also keeps first-touch
 * campaign tags for the sign-up that may follow (lib/attribution.ts).
 */
export function VisitBeacon() {
  useEffect(() => {
    const { search, pathname, hostname } = window.location;
    captureAttribution(search, pathname);
    try {
      if (sessionStorage.getItem("rap-visit")) return;
      sessionStorage.setItem("rap-visit", "1");
    } catch {
      return; // storage blocked: cannot tell a new visit from a reload, so send nothing
    }
    trackAnonymous("landing_viewed", {
      page: pageCategory(pathname),
      referrer_type: referrerType(document.referrer, hostname.toLowerCase()),
    });
  }, []);
  return null;
}
