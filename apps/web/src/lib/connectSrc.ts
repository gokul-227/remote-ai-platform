// The CSP connect-src list for a build, from its public env (used by next.config.ts).
// API_URL/SUPABASE_URL vary per environment and are baked in at build time, so
// connect-src matches whichever backend this build talks to. Only a real
// Supabase project is listed: WorkOS builds leave it unset, and a placeholder
// host is never allowed.
type Env = Record<string, string | undefined>;

export function connectSrc(env: Env): string {
  const apiUrl = env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const supabase = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const supabaseUrl = /placeholder/i.test(supabase) ? "" : supabase;
  // Browser error reports go to the Sentry ingest host named in the DSN; without
  // it the browser silently blocks every report.
  let sentryOrigin = "";
  try {
    sentryOrigin = env.NEXT_PUBLIC_SENTRY_DSN ? new URL(env.NEXT_PUBLIC_SENTRY_DSN).origin : "";
  } catch {
    sentryOrigin = "";
  }
  return `connect-src 'self' https://api.github.com ${apiUrl} ${supabaseUrl} ${sentryOrigin}`
    .replace(/\s+/g, " ")
    .trim();
}
