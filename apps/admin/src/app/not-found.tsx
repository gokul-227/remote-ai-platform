import type { Metadata } from "next";
import { BrandLogo } from "@/console/logo";
import { EmptyStateArt } from "@/console/illustrations";
import { StoredTheme } from "./StoredTheme";

export const metadata: Metadata = {
  title: "Page not found — Operations console",
  robots: { index: false, follow: false },
};

// Served for any path the console does not have (the static server answers 404
// with this page instead of falling back to the console shell). Console screens
// live behind hash links on "/", so the only way back is the console itself.
export default function NotFound() {
  return (
    <main className="auth-shell">
      <StoredTheme />
      <div className="auth-panel">
        <div className="card signin-card not-found-card" role="alert">
          <span className="signin-logo">
            <BrandLogo s={40} alt="Remote AI Platform" />
            <span>Remote AI Platform</span>
          </span>
          <EmptyStateArt variant="search" />
          <h1>Page not found</h1>
          <p className="muted">This address is not part of the operations console.</p>
          <a className="btn primary" href="/">
            Open the console
          </a>
        </div>
      </div>
    </main>
  );
}
