import { API_URL, fetchPublicJob } from "./site";
import { internalPublicReadHeaders } from "./internalPublicRead";
export const labels = {
  people: "Professional profile",
  companies: "Company",
  jobs: "Remote job",
  groups: "Community",
  events: "Event",
};
type Preview = { title: string; subtitle?: string | null; description?: string | null; starts_at?: string | null; ends_at?: string | null };
export async function preview(kind: string, id: string): Promise<Preview | null> {
  if (!Object.hasOwn(labels, kind) || !/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) return null;
  if (kind === "jobs") {
    const job = await fetchPublicJob(id, true);
    return job && !job.expired_at ? { title: job.title, subtitle: job.company_name } : null;
  }
  const response = await fetch(API_URL + "/api/v1/public/preview/" + kind + "/" + id, {
    cache: "no-store",
    headers: internalPublicReadHeaders(),
    signal: AbortSignal.timeout(6000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw Error("Public preview unavailable");
  return response.json();
}
