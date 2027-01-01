import { OrgSwitcher } from "../OrgSwitcher";
import { CompareCandidates, MAX_COMPARE } from "../CompareCandidates";
import { AddToPool } from "../TalentPools";
import { OfferTask } from "../OfferTask";
import { useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi, displayName, safeHref } from "../live";
import { downloadCsv } from "@/lib/csv";
import { Ic, Av, Btn, Card, Tag, cx } from "../rap_kit";
import { visit, Empty, LoadError, Loading, Page, Stat } from "./shared";

const STAGES = ["Applied", "In review", "Shortlisted", "Invited", "Accepted", "Cancelled"];
export function Candidates() {
  const [q, setQ] = useState("");
  const [min, setMin] = useState(0);
  // Live: real applications for this company's jobs; pipeline moves are real status changes.
  const appsQ = useApi<any[]>("/applications/company", { limit: 100 });
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const stageOf = (st: string) =>
    st === "REVIEWING"
      ? 1
      : st === "SHORTLISTED"
        ? 2
        : st === "ACCEPTED"
          ? 4
          : st === "INVITED"
            ? 3
            : st === "CANCELLED"
              ? 5
              : 0;
  const NEXT: Record<string, string> = {
    SUBMITTED: "REVIEWING",
    APPLIED: "REVIEWING",
    INVITED: "REVIEWING",
    REVIEWING: "SHORTLISTED",
    SHORTLISTED: "ACCEPTED",
  };
  const list = (appsQ.data ?? [])
    .filter((a: any) => !["REJECTED", "WITHDRAWN"].includes(a.application.status))
    .map((a: any) => ({
      id: a.application.id,
      application: a.application,
      questions: a.job.screening_questions ?? [],
      userId: a.candidate.id,
      status: a.application.status,
      job: a.job.title,
      n: displayName(a.candidate),
      r: a.candidate.headline || a.candidate.primary_role || "Professional",
      sc: a.match ? Math.round(a.match.overall_score) : null,
      m: a.match,
      sk: a.candidate.skills || [],
      st: stageOf(a.application.status),
      ex: a.candidate.years_of_experience != null ? `${a.candidate.years_of_experience} yrs` : "—",
      loc: a.candidate.location || "—",
      rate: a.candidate.hourly_rate != null ? `USD ${a.candidate.hourly_rate}/hr` : "—",
      why: a.match?.reasoning || "Match details appear once the candidate's match for this role has been calculated.",
    }))
    .sort((a, b) => (b.sc ?? -1) - (a.sc ?? -1));
  const DONE: Record<string, string> = {
    REVIEWING: "Moved to review. You can now shortlist or reject.",
    SHORTLISTED: "Shortlisted.",
    ACCEPTED: "Accepted. Send an offer from Contracts when you are ready.",
    REJECTED: "Rejected. The application has left your list.",
  };
  const setStatus = async (id: string, status: string) => {
    setErr("");
    setDone("");
    try {
      await api.patch(`/applications/${id}/status`, { status });
      setDone(DONE[status] ?? "Updated.");
      appsQ.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "That move isn't allowed for this application."));
    }
  };
  const message = async (userId: string) => {
    try {
      await api.post("/conversations", { participant_id: userId });
    } catch {}
    visit("messenger");
  };
  const exportCsv = () =>
    downloadCsv("candidates", [
      ["Name", "Role", "Job", "Status", "Match", "Skills", "Location"],
      ...shown.map((c: any) => [c.n, c.r, c.job, c.status, c.sc ?? "", c.sk.join("; "), c.loc]),
    ]);
  const [sel, setSel] = useState<string | null>();
  const detail = useRef<HTMLDivElement>(null);
  // Narrow screens stack the details under the list, so bring them into view.
  const choose = (id: string) => {
    setSel(id);
    if (window.matchMedia?.("(max-width: 999px)")?.matches)
      requestAnimationFrame(() => detail.current?.scrollIntoView?.({ block: "start" }));
  };
  const [saved, setSaved] = useState<string[]>([]);
  const toggleSaved = (id: string) => setSaved((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const [savedOnly, setSavedOnly] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const toggleCompare = (id: string) =>
    setCompare((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < MAX_COMPARE ? [...ids, id] : ids));
  const move = (id: string) => {
    const c = list.find((x: any) => x.id === id);
    if (!c) return;
    const next = NEXT[c.status];
    if (next) setStatus(id, next);
  };
  const shown = list.filter(
    (c: any) =>
      (c.sc ?? 0) >= min &&
      (!savedOnly || saved.includes(c.id)) &&
      (c.n + c.r + c.sk.join(" ")).toLowerCase().includes(q.toLowerCase()),
  );
  const cur = sel === null ? null : (shown.find((c) => c.id === sel) ?? shown[0]);
  const attachment = async (id: string, file: string) => {
    setErr("");
    try {
      const { data } = await api.get(
        "/applications/" + encodeURIComponent(id) + "/attachments/" + encodeURIComponent(file),
      );
      const url = safeHref(data.url);
      if (!url) throw new Error();
      window.location.assign(url);
    } catch (e) {
      setErr(extractErrorMessage(e, "We couldn’t open this attachment."));
    }
  };
  return (
    <Page
      art="hiring"
      title="Applicants"
      sub="Applications and invitations ranked by match score"
      w="max-w-none"
      act={
        <>
          <Btn v="outline" icon="download" onClick={exportCsv}>
            Export
          </Btn>
          <Btn v="primary" icon="users" onClick={() => visit("engineers")}>
            Invite candidates
          </Btn>
        </>
      }
    >
      <OrgSwitcher />
      {appsQ.data && (
        <>
          {appsQ.data.length === 100 && (
            <p className="mb-2 text-sm">Showing results from the latest 100 applications and invitations.</p>
          )}
          <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
            <Stat l="Applications and invites" v={String(list.length)} i="users" />
            <Stat
              l="Avg match score"
              v={(() => {
                const s2 = list.filter((c: any) => c.sc != null);
                return s2.length ? Math.round(s2.reduce((a: number, c: any) => a + c.sc, 0) / s2.length) + "%" : "—";
              })()}
              i="target"
            />
            <Stat l="Shortlisted" v={String(list.filter((c: any) => c.st === 2).length)} i="star" />
            <Stat l="Accepted" v={String(list.filter((c: any) => c.st === 4).length)} i="check" />
          </div>
          <Card c="mt-4 rounded-xl" p="p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex h-10 flex-1 items-center gap-2 rounded-full bg-slate-100 px-3"
                style={{ minWidth: 220 }}
              >
                <Ic n="search" s={16} c="text-slate-500" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search name, role or skill"
                  aria-label="Search candidates"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
              {[
                ["All", 0],
                ["90+", 90],
                ["95+", 95],
              ].map((x: any) => (
                <button
                  key={x[0]}
                  onClick={() => setMin(x[1])}
                  className={cx(
                    "h-10 rounded-full px-4 text-sm font-semibold",
                    min === x[1] ? "bg-brand-soft text-link" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                  )}
                >
                  Match {x[0]}
                </button>
              ))}
              <button
                onClick={() => setSavedOnly(!savedOnly)}
                className={cx(
                  "flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold",
                  savedOnly ? "bg-brand-soft text-link" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                )}
              >
                <Ic n="bookmark" s={14} />
                {saved.length > 0 ? `Saved (${saved.length})` : "Saved"}
              </button>
              <span className="ml-auto text-sm text-slate-500" aria-live="polite">
                {shown.length} {shown.length === 1 ? "candidate" : "candidates"}
              </span>
            </div>
          </Card>
        </>
      )}
      {err && !cur && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {err}
        </p>
      )}
      {done && !cur && (
        <p role="status" className="mt-3 text-sm text-green-700">
          {done}
        </p>
      )}
      {appsQ.loading && <Loading text="Loading candidates…" />}
      {!appsQ.loading && !!appsQ.error && (
        <LoadError what="your applicants" onRetry={appsQ.reload} error={appsQ.error} />
      )}
      {!appsQ.loading && !appsQ.error && !list.length && (
        <div className="mt-4">
          <Empty
            icon="users"
            text="No applicants yet"
            body="Applications to your job postings appear here, ranked by match score. Invite professionals to apply."
            action="Find professionals"
            to="engineers"
          />
        </div>
      )}
      {!!list.length && !shown.length && (
        <div className="mt-4">
          <Empty
            text="No matching applicants"
            body="Try another search or clear the filters."
            action="Clear filters"
            onAction={() => {
              setQ("");
              setMin(0);
              setSavedOnly(false);
              setSel(undefined);
            }}
          />
        </div>
      )}
      {compare.length > 0 && (
        <p className="mt-3 flex items-center gap-3 text-sm" role="status">
          {compare.length} of {MAX_COMPARE} selected to compare
          <button
            type="button"
            className="font-semibold text-link disabled:text-slate-400"
            disabled={compare.length < 2}
            onClick={() => setComparing(true)}
          >
            Compare side by side
          </button>
          <button
            type="button"
            className="text-slate-600"
            onClick={() => {
              setCompare([]);
              setComparing(false);
            }}
          >
            Clear
          </button>
        </p>
      )}
      {comparing && compare.length >= 2 && <CompareCandidates ids={compare} onClose={() => setComparing(false)} />}
      {!!shown.length && (
        <div className="hiring-split">
          <Card c="hiring-list" p="p-2">
            <div role="group" aria-label="Candidate pipeline">
              {STAGES.map((stage, i) => (
                <span className="inline-block px-2 py-1 text-xs" key={stage}>
                  {stage} ({shown.filter((c) => c.st === i).length})
                </span>
              ))}
            </div>
            {shown.map((c, index) => (
              <div key={c.id} className="hiring-row" data-current={cur?.id === c.id}>
                <button
                  aria-label={[c.n, c.job, STAGES[c.st], c.sc != null ? c.sc + "%" : ""].filter(Boolean).join(", ")}
                  aria-pressed={cur?.id === c.id}
                  onClick={() => choose(c.id)}
                  onKeyDown={(e) => {
                    if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
                    e.preventDefault();
                    const next = index + (e.key === "ArrowUp" ? -1 : 1);
                    if (!shown[next]) return;
                    setSel(shown[next].id);
                    e.currentTarget.parentElement?.parentElement
                      ?.querySelectorAll<HTMLButtonElement>(".hiring-row > button:first-child")
                      [next]?.focus();
                  }}
                >
                  <Av name={c.n} s={36} />
                  <span className="min-w-0 flex-1">
                    <strong>{c.n}</strong>
                    <span className="block text-sm">{c.r}</span>
                    <span className="block text-sm">
                      {c.job} · {STAGES[c.st]}
                    </span>
                    {c.sc != null && <span className="font-semibold text-sm text-link">Match {c.sc}%</span>}
                  </span>
                </button>
                <button
                  aria-label={"Compare " + c.n}
                  aria-pressed={compare.includes(c.id)}
                  disabled={!compare.includes(c.id) && compare.length >= MAX_COMPARE}
                  onClick={() => toggleCompare(c.id)}
                  className={"text-xs font-semibold " + (compare.includes(c.id) ? "text-link" : "text-slate-500")}
                >
                  Compare
                </button>
                <button
                  aria-label={"Save " + c.n}
                  aria-pressed={saved.includes(c.id)}
                  onClick={() => toggleSaved(c.id)}
                  className={saved.includes(c.id) ? "text-link" : "text-slate-500"}
                >
                  <Ic n="bookmark" s={18} />
                </button>
              </div>
            ))}
          </Card>
          {cur && (
            <div ref={detail} className="hiring-detail">
              <Card c="h-fit rounded-xl" p="p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <Av name={cur.n} s={56} />
                    <div>
                      <p className="text-lg font-bold">{cur.n}</p>
                      <p className="text-sm text-slate-500">{cur.r}</p>
                    </div>
                  </div>
                  <button
                    aria-label="Close applicant"
                    onClick={() => setSel(null)}
                    className="rounded-full p-1 hover:bg-slate-100"
                  >
                    <Ic n="x" s={16} />
                  </button>
                </div>
                <section className="my-4 space-y-2">
                  <h2 className="text-lg font-bold">Application for {cur.job}</h2>
                  <p className="whitespace-pre-wrap">{cur.application.cover_note || "No cover note provided."}</p>
                  {cur.application.answers?.map((a: { question_id: string; answer: string }, i: number) => (
                    <div key={a.question_id}>
                      <strong>
                        {cur.questions.find((q: { id: string }) => q.id === a.question_id)?.question ||
                          "Question " + (i + 1)}
                      </strong>
                      <p className="whitespace-pre-wrap">
                        {cur.questions.find((q: { id: string; type?: string }) => q.id === a.question_id)?.type === "file"
                          ? "A file, in the attachments below"
                          : a.answer}
                      </p>
                    </div>
                  ))}
                  {cur.application.attachment_ids?.map((file: string, i: number) => (
                    <Btn key={file} v="gray" onClick={() => attachment(cur.id, file)}>
                      Attachment {i + 1}
                    </Btn>
                  ))}
                </section>
                <div className="mt-3 rounded-lg bg-brand-soft p-3">
                  <p className="text-sm font-bold text-link">
                    {cur.m ? `Match ${cur.sc}%` : "Match not calculated yet"}
                  </p>
                  {(cur.m
                    ? [
                        ["Skills", Math.round(cur.m.skill_score)],
                        ["Experience", Math.round(cur.m.experience_score)],
                        ["Timezone", Math.round(cur.m.timezone_score)],
                        ["Availability", Math.round(cur.m.availability_score)],
                      ]
                    : []
                  )
                    .filter((x) => Number.isFinite(x[1]))
                    .map((x: any) => (
                      <div key={x[0]} className="mt-2">
                        <div className="flex justify-between text-xs text-slate-600">
                          <span>{x[0]}</span>
                          <span>{x[1]}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface">
                          <div className="h-1.5 rounded-full bg-brand" style={{ width: x[1] + "%" }} />
                        </div>
                      </div>
                    ))}
                </div>
                <div className="mt-3 rounded-lg bg-accent-soft p-3 text-sm">
                  <p className="mb-1 flex items-center gap-1 font-bold text-accent">
                    <Ic n="spark" s={14} />
                    Why this match
                  </p>
                  <p className="text-slate-700">{cur.why}</p>
                  {!!cur.m?.matching_skills?.length && <p>Matched skills · {cur.m.matching_skills.join(", ")}</p>}
                  {!!cur.m?.missing_skills?.length && <p>Missing skills · {cur.m.missing_skills.join(", ")}</p>}
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {cur.sk.map((k: string) => (
                    <Tag key={k} v="gray">
                      {k}
                    </Tag>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <p className="text-slate-500">Rate</p>
                    <p className="font-semibold">{cur.rate}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Location</p>
                    <p className="font-semibold">{cur.loc}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Experience</p>
                    <p className="font-semibold">{cur.ex}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Stage</p>
                    <p className="font-semibold">{STAGES[cur.st]}</p>
                  </div>
                </div>
                <AddToPool key={cur.userId} userId={cur.userId} name={cur.n} />
                <OfferTask key={`offer-${cur.userId}`} userId={cur.userId} name={cur.n} />
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Btn v="primary" icon="chat" full onClick={() => message(cur.userId)}>
                    Message
                  </Btn>
                  <Btn
                    v="outline"
                    icon="calendar"
                    full
                    onClick={() =>
                      cur.status === "REVIEWING"
                        ? setStatus(cur.id, "SHORTLISTED")
                        : setErr("Move the application to review first.")
                    }
                  >
                    Shortlist
                  </Btn>
                  <Btn v="gray" disabled={!NEXT[cur.status]} full onClick={() => move(cur.id)}>
                    Advance
                  </Btn>
                  <Btn
                    v="danger"
                    disabled={!["REVIEWING", "SHORTLISTED", "INVITED"].includes(cur.status)}
                    full
                    onClick={() => {
                      if (window.confirm(`Reject ${cur.n}'s application? This can't be undone.`))
                        void setStatus(cur.id, "REJECTED");
                    }}
                  >
                    Reject
                  </Btn>
                </div>
                {["SUBMITTED", "APPLIED"].includes(cur.status) && (
                  <p className="mt-2 text-sm text-slate-600">
                    New application: choose <b>Advance</b> to start reviewing it. Then you can shortlist or reject.
                  </p>
                )}
                {err && (
                  <p role="alert" className="mt-2 text-sm text-red-600">
                    {err}
                  </p>
                )}
                {done && (
                  <p role="status" className="mt-2 text-sm text-green-700">
                    {done}
                  </p>
                )}
              </Card>
            </div>
          )}
        </div>
      )}
    </Page>
  );
}

// RAP-F-046: a posting held by the scam check, or taken down after review; only staff can publish it.
