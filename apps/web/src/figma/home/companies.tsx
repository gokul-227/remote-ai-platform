import { Photo, photoFor } from "@/components/Photo";
import { useState } from "react";
import { useApi, goRoute, safeHref } from "../live";
import { FollowButton, followersLabel, useFollowedCompanies } from "../CompanyFollow";
import { FriendlyEmpty } from "../FriendlyEmpty";
import { Ic, Lg, Btn, Card, Tag, cx } from "../rap_kit";
import { visit, LoadError, Loading, Page } from "./shared";

function CompanyCard({ c, onOpen }: { c: any; onOpen: (id: string) => void }) {
  const [followers, setFollowers] = useState<number | null>(c.followers ?? null);
  return (
    <Card c="rap-company-card" p={false}>
      <div
        className="rap-company-cover"
        data-tone={[...String(c.n ?? "")].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 5) % 4}
      >
        <Photo name={photoFor([c.ind, c.tag].join(" "), c.n)} sizes="(max-width: 720px) 100vw, 340px" />
      </div>
      <button className="rap-company-logo" onClick={() => onOpen(c.id)} aria-label={`Open ${c.n}`}>
        {c.logo ? <img src={c.logo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Lg name={c.n} s={64} />}
      </button>
      <div className="rap-company-info">
        <button className="rap-company-name" onClick={() => onOpen(c.id)}>
          {c.n}
        </button>
        {(c.ind || c.size) && (
          <p className="rap-company-meta">
            <Ic n="building" s={14} />
            {[c.ind, c.size && `${c.size} employees`].filter(Boolean).join(" · ")}
          </p>
        )}
        {c.loc && (
          <p className="rap-company-meta">
            <Ic n="pin" s={14} />
            {c.loc}
          </p>
        )}
        {c.tag && (
          <p className="rap-company-meta line-clamp-1">
            <Ic n="spark" s={14} />
            Focus: {c.tag}
          </p>
        )}
        <div className="mt-1 flex flex-wrap justify-center gap-1">
          {c.hiring && <Tag v="blue">Hiring</Tag>}
          {c.verified && <Tag v="gray">Verified</Tag>}
        </div>
        <p className="rap-company-stats rap-company-meta">
          <Ic n="users" s={14} />
          {[
            followers !== null && followersLabel(followers),
            c.jobs > 0 && `${c.jobs} open role${c.jobs === 1 ? "" : "s"}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="rap-company-actions">
        <FollowButton
          sm
          companyId={c.id}
          name={c.n}
          initial={c.following}
          onChange={(s) => setFollowers(s.followers)}
        />
        <Btn v="outline" sm onClick={() => onOpen(c.id)}>
          View page
        </Btn>
      </div>
    </Card>
  );
}

export function Companies() {
  // Live: /companies/public with open-role counts from real postings.
  const [q, setQ] = useState("");
  const [hiring, setHiring] = useState(false);
  const [onlyFollowed, setOnlyFollowed] = useState(false);
  const cos = useApi<any[]>("/companies/public", { limit: 100 });
  const followed = useFollowedCompanies();
  const jobs = useApi<any[]>("/jobs", { source: "DIRECT", limit: 100 });
  const roles = (id: string) => (jobs.data ?? []).filter((j: any) => j.company_id === id).length;
  const COS = (cos.data ?? []).map((c: any) => ({
    id: c.id,
    n: c.name,
    ind: c.industry,
    size: c.company_size,
    loc: c.location,
    jobs: jobs.data && !jobs.error ? roles(c.id) : null,
    hiring: c.hiring_status === "actively_hiring" || roles(c.id) > 0,
    tag: (c.tech_stack || []).join(", "),
    verified: c.is_verified,
    logo: safeHref(c.logo_url),
    followers: typeof c.follower_count === "number" ? c.follower_count : null,
    following: typeof c.is_following === "boolean" ? c.is_following : "follower_count" in c ? false : undefined,
  }));
  const list = COS.filter(
    (c: any) =>
      (!onlyFollowed || !!followed?.has(c.id)) &&
      (!hiring || c.hiring) &&
      [c.n, c.ind, c.loc, c.tag].filter(Boolean).join(" ").toLowerCase().includes(q.toLowerCase()),
  );
  const liveRoleCount = COS.reduce((n: number, company: any) => n + (company.jobs ?? 0), 0);
  const open = (id: string) => {
    goRoute(`company/${encodeURIComponent(String(id))}`);
  };
  return (
    <Page
      art="companies"
      title="Companies"
      sub="Follow companies and teams, see their work and find open roles"
      w="max-w-none"
      head={
        <div className="rap-discovery-stats rap-head-stats" aria-live="polite">
          <span>
            <b>{cos.loading && !cos.data ? "…" : COS.length}</b> {COS.length === 1 ? "company" : "companies"}
          </span>
          <span>
            <b>{jobs.loading ? "…" : liveRoleCount}</b> open {liveRoleCount === 1 ? "role" : "roles"}
          </span>
          {followed && (
            <span>
              <b>{followed.size}</b> followed
            </span>
          )}
        </div>
      }
    >
      <Card c="company-tools mb-3" p="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-10 flex-1 items-center gap-2 rounded-full bg-slate-100 px-3">
            <Ic n="search" s={16} c="text-slate-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search companies, industries or focus"
              aria-label="Search companies"
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
          <button
            aria-pressed={hiring}
            onClick={() => setHiring(!hiring)}
            className={cx(
              "h-9 rounded-md px-4 text-[15px] font-semibold",
              hiring ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
            )}
          >
            Hiring now
          </button>
          {followed && (
            <button
              aria-pressed={onlyFollowed}
              onClick={() => setOnlyFollowed(!onlyFollowed)}
              className={cx(
                "h-9 rounded-md px-4 text-[15px] font-semibold",
                onlyFollowed ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
              )}
            >
              Companies you follow ({followed.size})
            </button>
          )}
          <span className="text-sm text-slate-500">
            {cos.error
              ? ""
              : cos.loading
                ? "Loading…"
                : `${list.length} ${list.length === 1 ? "company" : "companies"}`}
          </span>
        </div>
      </Card>
      {!!jobs.error && <LoadError what="open roles" error={jobs.error} onRetry={jobs.reload} />}
      {!!cos.error && <LoadError what="companies" error={cos.error} onRetry={cos.reload} />}
      {cos.loading && !cos.data && <Loading text="Loading companies…" />}
      <div className="rap-company-grid">
        {list.map((c: any) => (
          <CompanyCard key={c.id} c={c} onOpen={open} />
        ))}
        {!cos.loading && !cos.error && list.length === 0 && (
          <Card c="rap-company-empty col-span-full">
            <FriendlyEmpty
              tone="orange"
              icon="building"
              title={q || hiring || onlyFollowed ? "Find a team that fits" : "Discover your next team"}
              body={
                q || hiring || onlyFollowed
                  ? "No companies match these filters. Try a broader search or include teams that are not currently hiring."
                  : "Company pages bring team information and open roles together. Explore jobs while more teams build their presence here."
              }
              action={
                <Btn
                  onClick={() => {
                    if (q || hiring || onlyFollowed) {
                      setQ("");
                      setHiring(false);
                      setOnlyFollowed(false);
                    } else visit("jobs");
                  }}
                >
                  {q || hiring || onlyFollowed ? "Clear filters" : "Explore jobs"}
                </Btn>
              }
            />
            <div className="border-t border-slate-200 pt-4">
              <h3 className="font-semibold">Look beyond the job title</h3>
              <p className="mt-1 text-sm text-slate-500">
                Use company pages to review a team&apos;s focus, location and current opportunities before you apply.
              </p>
            </div>
          </Card>
        )}
      </div>
    </Page>
  );
}
