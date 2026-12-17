import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useApi } from "./live";

type DirectoryProfile = { id: string; user_id: string; hourly_rate?: number; years_of_experience?: number };

const size = 100;

export function useProfileDirectory(
  term: string,
  initial?: { rows: DirectoryProfile[]; total?: number },
  filters: Record<string, string | number | boolean> = {},
) {
  const { user } = useAuth();
  const key = JSON.stringify([user?.id, term, filters]);
  const [previous, setPrevious] = useState({ key, rows: [] as DirectoryProfile[], skip: 0 });
  if (previous.key !== key) setPrevious({ key, rows: [], skip: 0 });
  const seeded = initial && previous.skip === 0;
  const request = useApi<DirectoryProfile[]>(
    seeded ? null : term || Object.keys(filters).length ? "/engineers/search" : "/engineers",
    {
      ...(term ? { query: term } : {}),
      ...filters,
      limit: size,
      skip: previous.skip,
    },
  );
  const page = seeded ? { ...request, data: initial.rows, total: initial.total } : request;
  const rows = page.data ?? [];
  const skip = previous.skip + rows.length;
  const data = [...new Map([...previous.rows, ...rows].map((row) => [row.id, row])).values()];
  return {
    ...page,
    data,
    more: rows.length > 0 && (page.total == null ? rows.length === size : skip < page.total),
    next: () => setPrevious({ key, rows: data, skip }),
  };
}

export function ProfilePages({ directory: d }: { directory: ReturnType<typeof useProfileDirectory> }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
      <span role="status">
        {d.error
          ? "Could not load profiles."
          : d.loading
            ? "Loading profiles…"
            : `${d.data.length.toLocaleString()}${d.total == null ? "" : " of " + d.total.toLocaleString()} matching public profiles loaded`}
      </span>
      {(!!d.error || d.more) && (
        <button
          type="button"
          className="rounded-full bg-[#145bcc] hover:bg-[#104cae] px-5 py-3 font-semibold text-white focus-visible:outline-2"
          onClick={d.error ? d.reload : d.next}
        >
          {d.error ? "Retry" : "Load more profiles"}
        </button>
      )}
    </div>
  );
}
