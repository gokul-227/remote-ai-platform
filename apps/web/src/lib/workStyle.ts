type JobStyle = { is_remote?: boolean | null; workplace_type?: string | null; location?: string | null };

export function workStyle(job: JobStyle) {
  switch (job.workplace_type) {
    case "hybrid": return "Hybrid";
    case "onsite": return "On-site";
    case "remote": return "Remote";
    default: return job.is_remote == null ? "Work style not stated" : job.is_remote ? "Remote" : "On-site";
  }
}

export function geography(job: JobStyle) {
  const location = job.location?.trim();
  return location && !/^(remote|hybrid|on-?site|not specified)$/i.test(location) ? location : "";
}

export function jobPlace(job: JobStyle) {
  return [geography(job), workStyle(job)].filter(Boolean).join(" · ");
}
