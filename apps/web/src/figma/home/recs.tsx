import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi, toFigmaJob, goRoute, statusOf } from "../live";
import { Ic, Lg, Btn, Card, Tag, Tabs, Notice } from "../rap_kit";
import { AI_TAB, WorkTabs } from "../rap_work";
import { Empty, LoadError, Loading, Page } from "./shared";

export function Recs({ kind = "all" }: { kind?: "all" | "freelance" }) {
  /* Live */ const [filter, setFilter] = useState("All");
  const matches = useApi<any[]>("/matching/recommendations", { limit: 50, kind });
  const jobIds = (matches.data ?? []).flatMap((m) => (m.job?.id ? [m.job.id] : []));
  const savedQ = useApi<any[]>(jobIds.length ? "/saved-jobs" : null, { limit: 100, job_ids: jobIds });
  const saved = new Set((savedQ.data ?? []).map((j: any) => j.id));
  const all = (matches.data ?? []).filter((m: any) => m.job && m.status !== "dismissed");
  const rows = all.filter(
    (m: any) => filter === "All" || (m.job.job_type || "").toLowerCase().includes(filter.toLowerCase()),
  );
  const [notice, setNotice] = useState("");
  const toggle = async (id: string) => {
    try {
      await (saved.has(id) ? api.delete(`/saved-jobs/${id}`) : api.post(`/saved-jobs/${id}`));
      savedQ.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn’t update your saved jobs. Please try again."));
    }
  };
  // "Not relevant" hides the match and is the feedback that measures match quality (A-10).
  const dismiss = async (matchId: string) => {
    try {
      await api.patch(`/matching/${matchId}/status`, { status: "dismissed" });
      matches.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "We couldn’t hide that match. Please try again."));
    }
  };
  return (
    <Page
      art="jobs"
      title={kind === "freelance" ? "Best matches" : "Recommended jobs"}
      sub="Compare your skills, experience, role, timezone, availability, rate and remote preferences."
    >
      {!!savedQ.error && <LoadError what="your saved jobs" onRetry={savedQ.reload} />}
      {kind === "freelance" ? (
        <WorkTabs
          items={["Best matches", "Most recent", "Saved", AI_TAB].map((k) => ({ key: k, label: k }))}
          v={AI_TAB}
        />
      ) : (
        <Tabs items={["All", "Contract", "Full-time"]} v={filter} set={setFilter} />
      )}
      <div className="mt-5 space-y-4">
        {matches.loading && (
          <Card>
            <Loading text="Finding your best matches…" />
          </Card>
        )}
        {!matches.loading && statusOf(matches.error) === 404 && (
          <Card>
            <div className="v2-empty">
              <Ic n="star" s={28} c="mx-auto" />
              <h2 className="text-base font-bold">Create your professional profile to see matches</h2>
              <p>
                Matches compare your skills, experience and preferences with every job. Until then, browse all jobs.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Btn onClick={() => goRoute("onboarding")}>Create my profile</Btn>
                <Btn v="outline" onClick={() => goRoute("jobs")}>
                  Browse jobs
                </Btn>
              </div>
            </div>
          </Card>
        )}
        {!matches.loading && !!matches.error && statusOf(matches.error) !== 404 && !matches.data && (
          <LoadError what="your matches" onRetry={matches.reload} />
        )}
        {rows.map((m: any) => {
          const j = toFigmaJob(m.job);
          return (
            <Card key={m.id}>
              <div className="flex items-start gap-4">
                <Lg name={j.co} />
                <div className="min-w-0 flex-1">
                  <button
                    onClick={() => goRoute("jobdetail/" + encodeURIComponent(j.id))}
                    className="text-left text-lg font-bold text-link"
                  >
                    {j.t}
                  </button>
                  <p className="mt-1 text-sm text-slate-500">{[j.co, j.loc, j.pay].filter(Boolean).join(" · ")}</p>
                </div>
                <Tag t="blue">{Math.round(m.overall_score)}% match</Tag>
              </div>
              {kind === "freelance" && (
                <p className="mt-2 text-sm">
                  {[j.post && `Posted ${j.post}`, j.type, j.lvl, m.job.timeline].filter(Boolean).join(" · ")}
                </p>
              )}
              {!!m.matching_skills?.length && (
                <p className="mt-2 text-sm">Matched skills · {m.matching_skills.slice(0, 5).join(", ")}</p>
              )}
              {!!m.missing_skills?.length && (
                <p className="mt-1 text-sm">Missing skills · {m.missing_skills.slice(0, 5).join(", ")}</p>
              )}
              {m.reasoning && !/doesn.t state an experience level/i.test(m.reasoning) && (
                <p className="my-4 text-sm text-slate-600">{m.reasoning}</p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Btn onClick={() => goRoute("jobdetail/" + encodeURIComponent(j.id))}>View match & apply</Btn>
                <Btn
                  v={saved.has(j.id) ? "soft" : "gray"}
                  icon="bookmark"
                  disabled={savedQ.loading || !!savedQ.error}
                  onClick={() => toggle(j.id)}
                >
                  {saved.has(j.id) ? "Saved" : "Save job"}
                </Btn>
                <Btn v="gray" onClick={() => dismiss(m.id)}>
                  Not relevant
                </Btn>
              </div>
            </Card>
          );
        })}
        {!matches.loading &&
          !matches.error &&
          !rows.length &&
          (all.length ? (
            <Empty
              icon="star"
              text="No matches for this filter"
              body="Try another job type to see the rest of your matches."
              action="Show all matches"
              onAction={() => setFilter("All")}
            />
          ) : (
            <Empty
              icon="star"
              text="No matches yet"
              body={
                kind === "freelance"
                  ? "New contract and freelance projects that fit your skills and preferences appear here. You can also browse every open project."
                  : "Add your skills and work preferences and we’ll match you with roles as they’re posted."
              }
              action="Update job preferences"
              to="onboarding"
            />
          ))}
      </div>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </Page>
  );
}
// Application status as a readable, coloured pill (never the raw enum).
