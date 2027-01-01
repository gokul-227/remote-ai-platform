const key = "rap-invite";
export function rememberInvite(search: string) {
  try {
    const code = new URLSearchParams(search).get("ref");
    sessionStorage.removeItem(key);
    if (code && /^[a-zA-Z0-9_-]{24}$/.test(code))
      sessionStorage.setItem(key, JSON.stringify({ code, until: Date.now() + 3600000 }));
  } catch {
    /* Storage is optional. */
  }
}
export function inviteHeaders() {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (value?.until > Date.now() && /^[a-zA-Z0-9_-]{24}$/.test(value.code))
      return { "X-RAP-Referral": String(value.code) };
  } catch {
    /* Sign-in still works. */
  }
  return {};
}
// Only moments that are about working with other people: a new project or channel. Saving a job is a
// private step; a prompt there covered the "Saved" confirmation a new member was looking for.
export function inviteMoment(method?: string, path?: string) {
  return method === "post" && !!path && /^\/(projects|channels)$/.test(path);
}
