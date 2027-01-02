import { useState } from "react";
import { Photo, photoFor } from "@/components/Photo";
import { FollowButton, followersLabel, useFollowedCompanies } from "../CompanyFollow";
import { CommunityHead, Pills, toneOf } from "../community/parts";
import { EmptyState, ErrorState, LoadingState } from "../States";
import { goRoute, safeHref, useApi } from "../live";
import { Btn, Ic, Lg } from "../rap_kit";

type Company = {
  id: string;
  name: string;
  industry?: string | null;
  company_size?: string | null;
  location?: string | null;
  tech_stack?: string[] | null;
  hiring_status?: string | null;
  is_verified?: boolean;
  logo_url?: string | null;
  follower_count?: number;
  is_following?: boolean;
};

function Logo({ name, url }: { name: string; url?: string | null }) {
  const src = safeHref(url ?? undefined);
  const [failed, setFailed] = useState(false);
  return (
    <span className="rap-cm-logo">
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <Lg name={name} s={76} r={20} />
      )}
    </span>
  );
}

function CompanyCard({ c, roles }: { c: Company; roles: number | null }) {
  const [followers, setFollowers] = useState(c.follower_count ?? null);
  const about = [c.industry, c.company_size && `${c.company_size} people`].filter(Boolean).join(" · ");
  return (
    <li className="rap-cm-card" data-co="" data-tone={toneOf(c.id)}>
      <div className="rap-cm-pic">
        <Photo name={photoFor([c.industry, ...(c.tech_stack ?? [])].join(" "), c.name)} />
        {!!roles && (
          <em>
            {roles} open role{roles === 1 ? "" : "s"}
          </em>
        )}
        <Logo name={c.name} url={c.logo_url} />
      </div>
      <div className="rap-cm-body">
        <h2>
          <a href={`#company/${encodeURIComponent(c.id)}`}>{c.name}</a>
        </h2>
        {about && (
          <p>
            <Ic n="building" s={18} /> {about}
          </p>
        )}
        {c.location && (
          <p>
            <Ic n="pin" s={18} /> {c.location}
          </p>
        )}
        {c.is_verified && (
          <p>
            <Ic n="shield" s={18} /> Verified
          </p>
        )}
        {followers !== null && (
          <p>
            <Ic n="users" s={18} /> {followersLabel(followers)}
          </p>
        )}
        <div className="rap-cm-answer">
          <FollowButton
            companyId={c.id}
            name={c.name}
            initial={typeof c.is_following === "boolean" ? c.is_following : "follower_count" in c ? false : undefined}
            onChange={(s) => setFollowers(s.followers)}
          />
        </div>
      </div>
    </li>
  );
}

/** Companies: who is here, who is hiring, and the ones you follow. */
export function Companies() {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState("all");
  const list = useApi<Company[]>("/companies/public", { limit: 100 });
  const followed = useFollowedCompanies();
  // Open roles are counted from real postings.
  const jobs = useApi<{ company_id?: string }[]>("/jobs", { source: "DIRECT", limit: 100 });
  const roles = (id: string) => (jobs.data ?? []).filter((j) => j.company_id === id).length;
  const term = q.trim().toLowerCase();
  const rows = (list.data ?? []).filter(
    (c) =>
      (only !== "mine" || !!followed?.has(c.id)) &&
      (only !== "hiring" || c.hiring_status === "actively_hiring" || roles(c.id) > 0) &&
      [c.name, c.industry, c.location, ...(c.tech_stack ?? [])].filter(Boolean).join(" ").toLowerCase().includes(term),
  );
  const narrowed = !!term || only !== "all";
  return (
    <div className="rap-gig rap-ac rap-cm">
      <CommunityHead
        tone="blue"
        title="Companies"
        sub="Follow a team and hear when it hires."
        art="companies"
        search={{ label: "Search companies", value: q, onChange: setQ }}
        action={<Btn onClick={() => goRoute("coprofile")}>Your company page</Btn>}
      />
      <Pills
        label="Which companies"
        items={[
          ["all", "All"],
          ["hiring", "Hiring now"],
          ...(followed ? [["mine", `Following (${followed.size})`] as const] : []),
        ]}
        value={only}
        onPick={setOnly}
      />
      {!!list.error && <ErrorState title="We couldn’t load companies" onRetry={list.reload} />}
      {list.loading && !list.data && <LoadingState text="Loading companies…" />}
      {list.data && !list.error && !rows.length && (
        <EmptyState
          icon="building"
          title={
            only === "mine" && !term
              ? "You don’t follow any company yet"
              : narrowed
                ? "No company matches"
                : "No companies yet"
          }
          text={
            only === "mine" && !term
              ? "Follow a company to hear when it posts a job."
              : narrowed
                ? "Try another word, or look at all of them."
                : "Open roles are in Jobs."
          }
          action={
            only === "mine" && !term ? (
              <Btn onClick={() => setOnly("all")}>Find companies to follow</Btn>
            ) : narrowed ? (
              <Btn
                onClick={() => {
                  setQ("");
                  setOnly("all");
                }}
              >
                Show all companies
              </Btn>
            ) : (
              <Btn onClick={() => goRoute("jobs")}>Search jobs</Btn>
            )
          }
        />
      )}
      {!!rows.length && (
        <ul className="rap-cm-grid">
          {rows.map((c) => (
            <CompanyCard key={c.id} c={c} roles={jobs.data && !jobs.error ? roles(c.id) : null} />
          ))}
        </ul>
      )}
    </div>
  );
}
