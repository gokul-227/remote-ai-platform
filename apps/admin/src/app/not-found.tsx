import type { Metadata } from "next";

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
      <div className="auth-panel">
        <div className="card signin-card" role="alert">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="signin-logo" src="/brand-lockup.svg" width={157} height={30} alt="Remote AI Platform" />
          <h1>Page not found</h1>
          <p className="muted">This address is not part of the operations console.</p>
          <a className="btn" href="/">
            Open the console
          </a>
        </div>
      </div>
    </main>
  );
}
