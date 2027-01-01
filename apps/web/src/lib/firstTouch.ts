// Kept in page memory only: nothing is stored on the visitor's device.
let first = "";
const publicPath = /^\/(?:jobs\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|remote-jobs(?:\/[a-z0-9-]{1,60}){0,2}|ai-training-jobs|signup|register|pricing)?$/i;

export function landing(url: URL, ref: string) {
  const data: Record<string, string> = { landing: publicPath.test(url.pathname) ? url.pathname : "/" };
  for (const name of ["utm_source", "utm_medium", "utm_campaign"]) {
    const value = url.searchParams.get(name);
    if (value && /^[a-z][a-z0-9_-]{0,47}$/i.test(value) && !/\d{6}/.test(value)) data[name] = value;
  }
  if (ref) {
    const host = new URL(ref).hostname;
    if (host !== url.hostname && !/(^|\.)remoteaiplatform\.com$/.test(host) &&
      host.length <= 100 && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) data.referrer = host;
  }
  return data;
}

export function firstTouchHeaders(): Record<string, string> {
  try {
    first ||= JSON.stringify(landing(new URL(location.href), document.referrer));
    if (first.length <= 600 && /^[ -~]+$/.test(first)) return { "X-Rap-Landing": first };
  } catch { /* An odd referrer must not stop sign-in. */ }
  return {};
}
