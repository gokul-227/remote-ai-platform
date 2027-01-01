/** Where to send a visitor after sign-in. No imports: safe for public pages. */

const RETURN_KEY = "rap-return-to";
export const AUTH_ROUTES = ["login", "register", "forgot", "reset", "callback"];

/** Remember the page a visitor was on when they were sent to sign in. */
export function rememberReturnTo(route: string) {
  if (!route || AUTH_ROUTES.includes(route.split("/")[0])) return;
  try {
    sessionStorage.setItem(RETURN_KEY, route);
  } catch {
    // Storage unavailable: they land on their home page instead.
  }
}

/** Leave deferred destinations in place until the member finishes onboarding. */
export function registrationRoute(): string {
  try {
    if (sessionStorage.getItem(RETURN_KEY) === "onboarding/resume") return takeReturnTo("onboarding");
  } catch {
    // Registration works without storage.
  }
  return "onboarding";
}

/** The remembered page, if there is one, without using it up. */
export function peekReturnTo(): string {
  try {
    const route = sessionStorage.getItem(RETURN_KEY);
    // Only a plain hash route of this app (name + optional id); never a URL.
    if (route && /^[a-z0-9]+(\/[A-Za-z0-9%._-]+)?$/.test(route) && !AUTH_ROUTES.includes(route.split("/")[0])) {
      return route;
    }
  } catch {
    // Storage unavailable.
  }
  return "";
}

/** Where to go after signing in: the remembered page (once), else `fallback`. */
export function takeReturnTo(fallback: string): string {
  const route = peekReturnTo();
  try {
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    // Storage unavailable.
  }
  return route || fallback;
}
