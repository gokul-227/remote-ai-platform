import { useState } from "react";
import { Photo, photoFor } from "@/components/Photo";
import { FollowButton, followersLabel, useFollowedCompanies } from "./CompanyFollow";
import { goRoute, safeHref, statusOf, toFigmaJob, useApi } from "./live";
import { ProfileSection } from "./ProfileSection";
import { CompanyBranding } from "./rap_billing_extras";
import { Btn, Ic, Lg } from "./rap_kit";
import { CompanySocialTabs } from "./rap_social";
import { ShareButtons } from "./ShareButtons";
import { EmptyState, ErrorState, LoadingState } from "./States";

type Org = {
  id: string;
  name: string;
  description?: string | null;
  industry?: string | null;
  location?: string | null;
  company_size?: string | null;
  website?: string | null;
  tech_stack?: string[];
  is_verified?: boolean;
  verified_domain?: string | null;
  domain_method?: string | null;
};
const TABS = ["Home", "Jobs", "Posts", "About", "Life", "Insights"] as const;

/** An organisation: who they are and their open jobs first, then what they post. */
export function Company() {
  const [id] = useState(
    () => new URLSearchParams(window.location.search).get("id") || sessionStorage.getItem("rap-company-id") || "",
  );
  const q = useApi<Org>(id ? `/companies/${id}` : null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const jobs = useApi<any[]>(id ? `/jobs/company/${id}` : null, { limit: 50 });
  const others = useApi<Org[]>("/companies/public", { limit: 6 });
  const [tab, setTab] = useState<(typeof TABS)[number]>("Home");
  const [followers, setFollowers] = useState<number | null>(null);
  const followed = useFollowedCompanies();
  const c = q.data;
  if (id && q.error && statusOf(q.error) !== 404 && !c)
    return <ErrorState title="We couldn’t load this company." onRetry={q.reload} />;
  if (!id || (q.error && !c))
    return (
      <EmptyState
        icon="building"
        title="Company not found"
        text="This page may have been removed."
        action={<Btn onClick={() => goRoute("companies")}>Browse companies</Btn>}
      />
    );
  if (!c) return <LoadingState text="Loading company…" />;

  const open = (jobs.data ?? []).filter((j) => j.is_active !== false).map(toFigmaJob);
  const facts = [c.industry, c.location, c.company_size && `${c.company_size} people`].filter(Boolean).join(" · ");
  const near = (Array.isArray(others.data) ? others.data : []).filter((o) => o.id !== c.id).slice(0, 4);

  const jobList = (limit?: number) => (
    <ProfileSection title="Open jobs">
      {jobs.loading && !jobs.data ? (
        <LoadingState text="Loading jobs…" />
      ) : jobs.error && !jobs.data ? (
        <ErrorState title="We couldn’t load the jobs." onRetry={jobs.reload} />
      ) : open.length ? (
        <ul className="rap-co-jobs">
          {open.slice(0, limit).map((j) => (
            <li key={j.id}>
              <button type="button" onClick={() => goRoute(`job/${j.id}`)}>
                <strong>{j.t}</strong>
                <span>{[j.loc, j.pay].filter(Boolean).join(" · ")}</span>
                <Ic n="right" s={20} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>No open jobs right now. Follow {c.name} to hear about the next one.</p>
      )}
      {!!limit && open.length > limit && (
        <Btn v="gray" c="justify-self-start min-h-12" onClick={() => setTab("Jobs")}>
          See all {open.length} jobs
        </Btn>
      )}
    </ProfileSection>
  );
  const about = (
    <ProfileSection title={`About ${c.name}`}>
      <p className="rap-pf-text">{c.description || "No description yet."}</p>
      {!!c.tech_stack?.length && (
        <ul className="rap-pf-skills" aria-label="What they work with">
          {c.tech_stack.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      <ShareButtons
        url={`${window.location.origin}/companies/${c.id}`}
        title={`${c.name} on Remote AI Platform`}
        label="Share company"
      />
    </ProfileSection>
  );

  return (
    <div className="rap-pf">
      <section className="rap-pf-hero" aria-label={c.name}>
        <div className="rap-pf-cover rap-co-cover">
          <Photo name={photoFor([c.industry, c.name].join(" "), c.name)} sizes="1200px" />
        </div>
        <div className="rap-pf-who">
          <div className="rap-pf-photo rap-co-logo">
            <Lg name={c.name} s={124} r={30} />
          </div>
          <div className="rap-pf-id">
            <h1>{c.name}</h1>
            {facts && <p>{facts}</p>}
            {followers !== null && <small>{followersLabel(followers)}</small>}
            <div className="rap-pf-badges">
              {c.is_verified && <b data-kind="good">Verified</b>}
              {c.verified_domain && (
                <b data-kind="good">
                  {c.domain_method === "email" ? "Company email confirmed" : "Domain confirmed"}: {c.verified_domain}
                </b>
              )}
              {open.length > 0 && (
                <b data-kind="blue">
                  {open.length} open {open.length === 1 ? "job" : "jobs"}
                </b>
              )}
            </div>
          </div>
          <div className="rap-pf-act">
            <FollowButton companyId={c.id} name={c.name} onChange={(s) => setFollowers(s.followers)} />
            {open.length > 0 && <Btn onClick={() => setTab("Jobs")}>See open jobs</Btn>}
            {safeHref(c.website) && (
              <a className="rap-co-web" href={safeHref(c.website)} target="_blank" rel="noopener noreferrer">
                <Ic n="external" s={18} />
                Website
              </a>
            )}
          </div>
        </div>
      </section>
      <nav className="rap-co-tabs" aria-label={`${c.name} pages`}>
        {TABS.map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      <div className="rap-pf-columns" data-single={!near.length}>
        <div>
          {tab === "Home" && (
            <>
              {jobList(4)}
              {about}
              <CompanyBranding companyId={id} />
            </>
          )}
          {tab === "About" && about}
          {tab === "Jobs" && jobList()}
          {(tab === "Posts" || tab === "Life" || tab === "Insights") && (
            <CompanySocialTabs company={c} activeTab={tab} />
          )}
        </div>
        {near.length > 0 && (
          <aside>
            <ProfileSection title="More companies">
              <ul className="rap-co-more">
                {near.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => goRoute(`company/${o.id}`)}>
                      <Lg name={o.name} s={46} r={14} />
                      <b>{o.name}</b>
                    </button>
                    <FollowButton
                      sm
                      companyId={o.id}
                      name={o.name}
                      initial={followed ? followed.has(o.id) : undefined}
                    />
                  </li>
                ))}
              </ul>
            </ProfileSection>
          </aside>
        )}
      </div>
    </div>
  );
}
