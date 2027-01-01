"use client";

import { firstTouchHeaders } from "@/lib/firstTouch";
import { useLayoutEffect } from "react";
import { AuthProvider, useAuth } from "@/lib/auth";
import { markMember } from "@/figma/theme";
import { VisitBeacon } from "@/lib/VisitBeacon";

function GuestAppearance() {
  const { user, loading } = useAuth();
  useLayoutEffect(() => {
    firstTouchHeaders();
    // Wait for the stored session to hydrate, or a member would see a flash of
    // the light theme before the boot script's choice is confirmed.
    if (!user && !loading) {
      document.documentElement.dataset.theme = "light";
      document.documentElement.style.colorScheme = "light";
      markMember(false);
    }
  }, [user, loading]);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <GuestAppearance />
      <VisitBeacon />
      {children}
    </AuthProvider>
  );
}
