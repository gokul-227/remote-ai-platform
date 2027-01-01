type JobStyle = { is_remote?: boolean | null; workplace_type?: string | null; location?: string | null };

export function workStyle(job: JobStyle) {
  switch (job.workplace_type) {
    case "hybrid": return "Hybrid";
    case "onsite": return "On-site";
    case "remote": return "Remote";
    default: return job.is_remote == null ? "Work style not stated" : job.is_remote ? "Remote" : "On-site";
  }
}

/** The place in a job's location text, without the work-style words ("Remote, Europe" -> "Europe"). */
export function geography(job: JobStyle) {
  const location = (job.location ?? "")
    .replace(/\((?:remote|hybrid|on-?site)\)/gi, "")
    .replace(/^\s*(?:remote|hybrid|on-?site)\s*\(([^()]+)\)\s*$/i, "$1")
    .replace(/^\s*(?:remote|hybrid|on-?site)\s+(?:in|from)\s+/i, "")
    .replace(/^\s*(?:remote|hybrid|on-?site)\s*[,:;/–-]\s*/i, "")
    .replace(/\s*[,;/–-]\s*(?:remote|hybrid|on-?site)\s*$/i, "")
    .trim();
  return location && !/^(remote|hybrid|on-?site|not specified|anywhere|worldwide)$/i.test(location) ? location : "";
}

/**
 * How and from where a job can be done, work style first: "Remote · from anywhere", "Remote · from Europe",
 * "Hybrid · Berlin, Germany", "On-site · Hamburg, Germany". Every job shows this (all jobs stay visible).
 */
export function jobPlace(job: JobStyle) {
  const style = workStyle(job);
  const place = geography(job);
  if (style === "Remote") return `Remote · from ${place || "anywhere"}`;
  return [style, place].filter(Boolean).join(" · ");
}
