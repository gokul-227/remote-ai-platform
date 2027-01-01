import { useApi, goRoute, statusOf } from "../live";
import { Ic, Lg, Btn, Card, Tag, Bar } from "../rap_kit";
import { openJob, visit, Loading, Page } from "./shared";

export function Dashboard() {
  /* Live */ const matches = useApi<any[]>("/matching/recommendations", { limit: 20 });
  const apps = useApi<any[]>("/applications/me", { limit: 100 });
  const prof = useApi<any>("/engineers/me");
  const active = (apps.data ?? []).filter((a: any) =>
    ["SUBMITTED", "APPLIED", "REVIEWING", "SHORTLISTED", "INVITED"].includes(a.application.status),
  ).length;
  const stat: Record<string, string> = {
    recs: matches.data ? `${matches.data.length} ${matches.data.length === 1 ? "role" : "roles"} matched to you` : "",
    applications: apps.data ? `${active} active` : "",
    workspace: "",
  };
  return (
    <Page
      art="salary"
      title="My career insights"
      sub="Keep your profile, opportunities and current work in one place"
      act={
        <Btn onClick={() => visit("jobs")} icon="search">
          Find jobs
        </Btn>
      }
    >
      <div className="rap-career-grid grid gap-4 md:grid-cols-3">
        {[
          ["My matches", "recs", "target", "Explore roles with a clear explanation of why they fit."],
          ["Applications", "applications", "file", "Follow your applications and invitations."],
          ["Current work", "workspace", "board", "Check your tasks, deliverables and milestones."],
        ].map(([title, path, icon, copy]) => (
          <Card key={path}>
            <Ic n={icon} c="text-link" s={28} />
            <h2 className="mt-4">{title}</h2>
            <p className="my-3 text-sm text-slate-500">{copy}</p>
            {stat[path] && <p className="mb-3 text-sm font-semibold">{stat[path]}</p>}
            <Btn v="outline" onClick={() => visit(path)}>
              Open {title.toLowerCase()}
            </Btn>
          </Card>
        ))}
      </div>
      <Card c="mt-5">
        <h2>{prof.data ? "Make your profile work for you" : "Create your professional profile"}</h2>
        <p className="my-3 text-slate-500">
          Add your experience, skills and work preferences so employers can understand what you bring.
        </p>
        {prof.data?.profile_score != null && (
          <div className="mb-4 max-w-xs">
            <p className="mb-1 text-sm font-semibold">Profile {Math.round(prof.data.profile_score)}% complete</p>
            <Bar v={prof.data.profile_score} />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Btn onClick={() => visit(prof.data ? "profile" : "onboarding")}>
            {prof.data ? "Review my profile" : "Build my profile"}
          </Btn>
          <Btn v="gray" onClick={() => visit("onboarding")}>
            Import a resume
          </Btn>
        </div>
      </Card>
      <Card c="mt-5">
        <h2>Recommended roles</h2>
        {matches.loading ? (
          <Loading text="Finding your best matches…" />
        ) : statusOf(matches.error) === 404 ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-slate-500">
            <span>Create your professional profile to get roles matched to you.</span>
            <Btn v="outline" sm onClick={() => goRoute("onboarding")}>
              Create my profile
            </Btn>
          </div>
        ) : matches.error && !matches.data ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-slate-500">
            <span>We couldn’t load your matches.</span>
            <Btn v="outline" sm onClick={matches.reload}>
              Try again
            </Btn>
          </div>
        ) : !(matches.data ?? []).length ? (
          <p className="mt-3 text-slate-500">
            No matches yet — complete your skills and preferences and we’ll match you as jobs arrive.
          </p>
        ) : (
          (matches.data ?? [])
            .filter((m: any) => m.job)
            .slice(0, 3)
            .map((m: any) => (
              <button
                key={m.id}
                onClick={() => openJob(m.job.id)}
                className="flex w-full items-center gap-4 border-t border-slate-100 py-4 text-left first:mt-3"
              >
                <Lg name={m.job.company_name || m.job.title} />
                <span className="flex-1">
                  <b>{m.job.title}</b>
                  <span className="block text-sm text-slate-500">
                    {m.job.company_name} · {m.job.location || "Remote"}
                  </span>
                </span>
                <Tag t="blue">{Math.round(m.overall_score)}% match</Tag>
                <Ic n="right" c="hidden sm:block" />
              </button>
            ))
        )}
      </Card>
    </Page>
  );
}
