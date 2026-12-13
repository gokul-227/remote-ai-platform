import api from "@/lib/api";

/** The AI reading of an uploaded resume runs on the server's worker (A-07): the upload answers
 * "processing", and the profile's `resume_parse_status` changes when the worker is done. */
export type ResumeParseStatus = "processing" | "parsed" | "failed" | "no_text" | "quota_exceeded";

export const RESUME_PARSE_MESSAGES: Record<ResumeParseStatus, string> = {
  processing: "We're still reading your resume. Your profile fills in when it's done; check back in a minute.",
  parsed: "Resume uploaded. We filled in empty profile fields from it; review and edit them.",
  failed: "Resume uploaded, but we couldn't read it automatically right now. Fill in your profile by hand.",
  no_text: "Resume uploaded, but it contains no readable text. Fill in your profile by hand.",
  quota_exceeded:
    "Resume uploaded. You've used this week's free AI call, so fill in your profile by hand, or upgrade to Plus for more AI calls each week.",
};

export function resumeParseMessage(status: string | null | undefined, fallback = "Resume uploaded."): string {
  return RESUME_PARSE_MESSAGES[status as ResumeParseStatus] ?? fallback;
}

/** The member's own profile as GET /engineers/me returns it; only the parse status is read here. */
export type OwnProfile = { resume_parse_status?: string | null } & Record<string, unknown>;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Poll the member's own profile until the worker has read the resume, or the time runs out.
 * Returns the last profile seen and its status ("processing" if it isn't done yet). */
export async function waitForResumeParse(
  { intervalMs = 2000, timeoutMs = 60_000, sleep = wait }: { intervalMs?: number; timeoutMs?: number; sleep?: (ms: number) => Promise<unknown> } = {},
): Promise<{ status: string; profile: OwnProfile | null }> {
  let profile: OwnProfile | null = null;
  for (let waited = 0; ; waited += intervalMs) {
    profile = (await api.get<OwnProfile>("/engineers/me")).data;
    // An older server may omit the status after another server accepted the upload.
    const status = profile?.resume_parse_status ?? "processing";
    if (status !== "processing" || waited >= timeoutMs) return { status, profile };
    await sleep(intervalMs);
  }
}
