import Link from "@/components/QuietLink";
import {
  JOB_TYPES,
  LIST_KEYS,
  SCALAR_KEYS,
  POSTED,
  REGIONS,
  SENIORITY,
  SORTS,
  WORKPLACE,
  chips,
  toQueryString,
  type Filters,
} from "@/lib/jobFilters";
import { API_URL, type PublicJob } from "@/lib/site";
import { cappedHeader } from "@/lib/landing";

/** Up to `limit` jobs for public filters (same names as the API), and the total. */
export async function fetchFilteredJobs(
  f: Filters,
  limit = 30,
  skip = 0,
): Promise<{ jobs: PublicJob[]; total: number; capped?: boolean; unavailable?: true }> {
  const qs = toQueryString({ ...f, sort: f.sort || "remote_first" });
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs?${qs}${qs ? "&" : ""}limit=${limit}&skip=${skip}`, {
      next: { revalidate: 600 },
    });
    if (!res.ok) return { jobs: [], total: 0, unavailable: true };
    const jobs: PublicJob[] = await res.json();
    return { jobs, total: Number(res.headers.get("x-total-count")) || jobs.length, capped: cappedHeader(res) };
  } catch {
    return { jobs: [], total: 0, unavailable: true };
  }
}

const selectCls = "h-11 min-w-0 w-full rounded-md border border-slate-300 bg-white px-2 text-sm";

function Select({
  name,
  label,
  options,
  value,
  any,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  value?: string;
  any: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600">
      {label}
      <select name={name} defaultValue={value ?? ""} className={selectCls}>
        <option value="">{any}</option>
        {value && !options.some((o) => o.value === value) && <option value={value}>{value}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Plain GET form: works without JavaScript, every result URL is shareable. */
export function PublicFilterForm({ value }: { value: Filters }) {
  const active = chips(value);
  // Preserve URL criteria not represented by a control, including repeated
  // values. Editing one visible filter must not silently discard the others.
  const visibleLists = new Set(["workplace", "region", "seniority", "job_type"]);
  const visibleScalars = new Set(["query", "posted_within", "sort", "has_salary", "visa_sponsorship"]);
  const hidden = [
    ...LIST_KEYS.flatMap((key) => (value[key] ?? []).slice(visibleLists.has(key) ? 1 : 0).map((v) => [key, v])),
    ...SCALAR_KEYS.flatMap((key) => (!visibleScalars.has(key) && value[key] ? [[key, value[key]!]] : [])),
  ];
  return (
    <form
      key={toQueryString(value)}
      method="get"
      action="/remote-jobs"
      role="search"
      aria-label="Filter remote jobs"
      className="mt-6 rounded-xl border border-slate-200 bg-white p-4"
    >
      {hidden.map(([name, v]) => (
        <input key={`${name}:${v}`} type="hidden" name={name} value={v} />
      ))}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600 sm:col-span-2">
          Keywords
          <input
            name="q"
            defaultValue={value.query ?? ""}
            placeholder='Title, skill or company — "exact phrase"'
            className="h-11 min-w-0 w-full rounded-md border border-slate-300 px-3 text-sm"
          />
        </label>
        <Select name="region" label="Location" options={REGIONS} value={value.region?.[0]} any="Anywhere" />
        <details className="rap-job-filter-disclosure col-span-full">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold text-brand sm:hidden">Filters</summary>
          <div className="rap-job-filter-controls grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          name="workplace"
          label="Workplace"
          options={WORKPLACE}
          value={value.workplace?.[0]}
          any="Any workplace"
        />
        <Select name="posted_within" label="Date posted" options={POSTED} value={value.posted_within} any="Any time" />
        <Select name="seniority" label="Experience" options={SENIORITY} value={value.seniority?.[0]} any="Any level" />
        <Select name="job_type" label="Job type" options={JOB_TYPES} value={value.job_type?.[0]} any="Any type" />
        <Select
          name="sort"
          label="Sort"
          options={[{ value: "all", label: "All jobs by date" }, ...SORTS.filter((o) => o.value !== "recent")]}
          value={value.sort}
          any="Remote first"
        />
          </div>
        </details>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="has_salary" value="true" defaultChecked={value.has_salary === "true"} />
          Has salary
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="visa_sponsorship"
            value="true"
            defaultChecked={value.visa_sponsorship === "true"}
          />
          Visa sponsorship
        </label>
        <button type="submit" className="ml-auto min-h-11 rounded-full bg-brand px-6 text-sm font-bold text-white">
          Show jobs
        </button>
        {(active.length > 0 || value.sort) && (
          <Link href="/remote-jobs" className="text-sm font-bold text-slate-600 underline">
            Clear all
          </Link>
        )}
      </div>
      {active.length > 0 && (
        <nav aria-label="Active job filters" className="mt-4 flex flex-wrap gap-2">
          {active.map((chip) => (
            <Link
              key={`${chip.key}:${chip.value}`}
              href={filterHref(chip.remove(value))}
              aria-label={`Remove ${chip.label} filter`}
              className="inline-flex min-h-11 max-w-full items-center gap-2 break-words rounded-full border border-slate-300 px-3 py-2 text-sm"
            >
              <span className="min-w-0 break-words">{chip.label}</span>
              <span aria-hidden="true" className="shrink-0">
                ×
              </span>
            </Link>
          ))}
        </nav>
      )}
    </form>
  );
}

export function filterHref(filters: Filters, page = 1) {
  const params = new URLSearchParams(toQueryString(filters));
  if (filters.query) {
    params.delete("query");
    params.set("q", filters.query);
  }
  if (page > 1) params.set("page", String(page));
  return `/remote-jobs${params.size ? `?${params}` : ""}`;
}
