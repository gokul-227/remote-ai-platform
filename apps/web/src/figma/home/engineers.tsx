import { MemberLinks } from "../MemberLinks";
import { ProfilePages, useProfileDirectory } from "../ProfileDirectory";
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi, goRoute, isMember, displayName } from "../live";
import { useAuth } from "@/lib/auth";
import { Ic, Av, Btn, Card, Tag, Modal, cx, Notice } from "../rap_kit";
import { visit, Page } from "./shared";
import { AddToPool } from "../TalentPools";

export function Engineers() {
  // Live: /engineers (or /engineers/search when searching); Connect and (for companies) Invite to a job are real.
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [pooling, setPooling] = useState<string | null>(null);
  const [avail, setAvail] = useState(false);
  const [tz, setTz] = useState("Any");
  const [maxRate, setMaxRate] = useState(0);
  const [sort, setSort] = useState("recent");
  const [notice, setNotice] = useState("");
  const [inviting, setInviting] = useState<any>(null);
  const q1 = useProfileDirectory(term, undefined, {
    ...(sort !== "recent" ? { sort } : {}),
    ...(maxRate > 0 ? { max_rate: maxRate } : {}),
    ...(avail ? { available_now: true } : {}),
    ...(tz !== "Any" ? { timezone_region: tz === "Americas" ? "America" : tz } : {}),
  });
  const conns = useApi<any[]>(user ? "/connections" : null, { limit: 200 });
  const myJobs = useApi<any[]>(isMember(user) ? "/jobs/company" : null, { limit: 100 });
  const known = new Set((conns.data ?? []).flatMap((c: any) => [c.sender_id, c.receiver_id]));
  const region = (t?: string | null) => (t || "").split("/")[0].replace("America", "Americas");
  const ENGS = (q1.data ?? [])
    .filter((e: any) => e.user_id !== user?.id)
    .map((e: any) => ({
      id: e.id,
      uid: e.user_id,
      photo: e.profile_image_url,
      n: displayName(e),
      r: e.headline || e.primary_role || "Professional",
      loc: e.location || "",
      rate: e.hourly_rate ?? 0,
      sk: e.skills || [],
      av: e.availability || (e.is_open_to_work ? "Open to work" : ""),
      exp: e.years_of_experience || 0,
      tz: region(e.timezone),
      verified: e.is_verified,
    }));
  const regions = [
    "Any",
    "Africa",
    "Americas",
    "Asia",
    "Europe",
    "Australia",
    "Pacific",
    "Atlantic",
    "Indian",
    "Antarctica",
    "Arctic",
    "UTC",
  ];
  const list = ENGS;
  const connect = async (uid: string) => {
    if (!user) {
      goRoute("login");
      return;
    }
    try {
      await api.post("/connections", { receiver_id: uid });
      conns.reload();
      setNotice("Connection request sent");
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that request."));
    }
  };
  const invite = async (jobId: string) => {
    try {
      await api.post(`/applications/jobs/${jobId}/invite/${inviting.id}`);
      setNotice(`${inviting.n} was invited to apply`);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't send that invitation."));
    }
    setInviting(null);
  };
  const open = (id: string) => {
    goRoute(`engineer/${encodeURIComponent(String(id))}`);
  };
  return (
    <Page
      art="people"
      title="Find people"
      act={
        <MemberLinks
          label="People and hiring"
          routes={user ? ["network", "invitations", "talent"] : ["talent", "companies"]}
        />
      }
      sub="Discover professionals by skills, availability and experience"
      w="max-w-none"
    >
      <div className="grid gap-4 grid-cols-1 xl:grid-cols-[260px_minmax(0,1fr)]">
        <Card c="min-w-0 h-fit rounded-xl" p="p-3 sm:p-4">
          <form
            role="search"
            aria-label="Professional directory"
            onSubmit={(e) => {
              e.preventDefault();
              setTerm(q.trim());
            }}
          >
            <label htmlFor="directory-keyword" className="mb-2 block text-sm font-semibold">
              Keyword
            </label>
            <div className="flex items-center gap-2">
              <input
                id="directory-keyword"
                type="search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  if (!e.target.value) setTerm("");
                }}
                placeholder="Name, role or skill"
                aria-label="Search professionals"
                className="h-11 min-w-0 flex-1 rounded-full bg-slate-100 px-3 text-base focus-visible:ring-2 focus-visible:ring-brand sm:text-sm"
              />
              <button
                type="submit"
                aria-label="Search directory"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-white"
              >
                <Ic n="search" s={20} />
              </button>
            </div>
          </form>
          {(q || term || avail || tz !== "Any" || maxRate > 0) && (
            <button
              type="button"
              className="min-h-11 text-sm font-semibold text-link"
              onClick={() => {
                setQ("");
                setTerm("");
                setAvail(false);
                setTz("Any");
                setMaxRate(0);
              }}
            >
              Clear search and filters
            </button>
          )}
          <details
            className="mt-2 border-t border-slate-200"
            ref={(el) => {
              if (!el || el.dataset.initialized) return;
              el.dataset.initialized = "true";
              el.open = window.matchMedia?.("(min-width: 80rem)").matches ?? false;
            }}
          >
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">
              Filters{(avail || tz !== "Any" || maxRate > 0) && " applied"}
            </summary>
            <p id="directory-zone" className="mb-2 text-sm font-semibold">
              Timezone
            </p>
            <div role="group" aria-labelledby="directory-zone" className="mb-4 flex flex-wrap gap-2">
              {regions.map((x) => (
                <button
                  key={x}
                  aria-pressed={tz === x}
                  onClick={() => setTz(x)}
                  className={cx(
                    "min-h-11 rounded-full px-3 py-1 text-sm font-semibold",
                    tz === x ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                  )}
                >
                  {x}
                </button>
              ))}
            </div>
            <label htmlFor="directory-rate" className="mb-1 block text-sm font-semibold">
              Maximum hourly rate (USD)
            </label>
            <input
              id="directory-rate"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="No limit"
              value={maxRate || ""}
              onChange={(e) => setMaxRate(Math.max(0, Number(e.target.value)))}
              className="mb-2 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base sm:text-sm"
            />
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={avail} onChange={(e) => setAvail(e.target.checked)} />
              Available now only
            </label>
            <div className="mt-4 rounded-lg bg-accent-soft p-3 text-sm">
              <p className="mb-1 flex items-center gap-1 font-bold text-accent">
                <Ic n="spark" s={14} />
                AI tip
              </p>
              <p className="text-slate-700">
                {isMember(user)
                  ? "Open a job’s Candidates view to see professionals ranked by match against that role."
                  : "Keep your own profile complete so companies find you here."}
              </p>
            </div>
          </details>
        </Card>
        <div>
          <Card c="mb-3 rounded-xl" p="p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">
                {q1.loading
                  ? "Loading…"
                  : `Showing ${list.length} professionals${q1.more ? " · more available below" : ""}`}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-500">Sort by</span>
                {[
                  ["recent", "Recently updated"],
                  ["rate", "Lowest rate"],
                  ["experience", "Experience"],
                ].map((x) => (
                  <button
                    key={x[0]}
                    aria-pressed={sort === x[0]}
                    onClick={() => setSort(x[0])}
                    className={cx(
                      "rounded-full px-3 py-1.5 font-semibold",
                      sort === x[0] ? "bg-brand-soft text-link" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                    )}
                  >
                    {x[1]}
                  </button>
                ))}
              </div>
            </div>
          </Card>
          <div className="space-y-3">
            {list.map((e: any) => (
              <Card key={e.id} c="rounded-xl" p="p-4">
                <div className="flex flex-wrap items-start gap-4">
                  <Av name={e.n} s={64} src={e.photo} />
                  <div className="min-w-[220px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button onClick={() => open(e.id)} className="text-[17px] font-bold text-link hover:underline">
                        {e.n}
                      </button>
                      {e.verified && <Tag v="gray">Verified</Tag>}
                    </div>
                    <p className="text-sm text-slate-700">{e.r}</p>
                    <p className="text-sm text-slate-500">
                      {[e.loc, e.exp ? `${e.exp} yrs` : ""].filter(Boolean).join(" · ")}
                      {(e.loc || e.exp) && e.av ? " · " : ""}
                      <span className={/now|open/i.test(e.av) ? "font-semibold text-emerald-700" : ""}>{e.av}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {e.sk.slice(0, 8).map((k: string) => (
                        <Tag key={k} v="gray">
                          {k}
                        </Tag>
                      ))}
                    </div>
                  </div>
                  <div className="text-right">
                    {e.rate > 0 && (
                      <p className="text-xl font-bold">
                        USD {e.rate}
                        <span className="text-sm font-medium text-slate-500">/hr</span>
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap justify-end gap-2">
                      <Btn
                        v={known.has(e.uid) ? "gray" : "outline"}
                        sm
                        onClick={() => (known.has(e.uid) ? visit("network") : connect(e.uid))}
                      >
                        {known.has(e.uid) ? "View network" : "Connect"}
                      </Btn>
                      {isMember(user) && (
                        <Btn v="primary" sm onClick={() => setInviting(e)}>
                          Invite
                        </Btn>
                      )}
                      {isMember(user) && (
                        <Btn v="outline" sm onClick={() => setPooling(pooling === e.uid ? null : e.uid)}>
                          {pooling === e.uid ? "Close pools" : "Pools"}
                        </Btn>
                      )}
                    </div>
                  </div>
                </div>
                {pooling === e.uid && <AddToPool userId={e.uid} name={e.n} />}
              </Card>
            ))}
            {!q1.loading && !!q1.error && !q1.data.length && (
              <Card c="rounded-xl" p="p-10">
                <div role="alert" className="text-center text-slate-500">
                  <p>We couldn’t load professionals.</p>
                  <Btn v="outline" sm c="mt-3" onClick={q1.reload}>
                    Try again
                  </Btn>
                </div>
              </Card>
            )}
            {(!q1.error || q1.data.length > 0) && <ProfilePages directory={q1} />}
            {!q1.loading && !q1.error && !q1.more && list.length === 0 && (
              <Card c="rounded-xl" p="p-10">
                <p className="text-center text-slate-500">
                  No professionals match these filters. Try a broader search.
                </p>
              </Card>
            )}
          </div>
        </div>
      </div>
      <Modal open={!!inviting} onClose={() => setInviting(null)} title={`Invite ${inviting?.n ?? ""} to apply`}>
        {(myJobs.data ?? []).filter((j: any) => j.is_active).length ? (
          <div className="space-y-2">
            {(myJobs.data ?? [])
              .filter((j: any) => j.is_active)
              .map((j: any) => (
                <button
                  key={j.id}
                  onClick={() => invite(j.id)}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50"
                >
                  <b>{j.title}</b>
                  <Ic n="send" s={16} />
                </button>
              ))}
          </div>
        ) : (
          <p className="text-slate-500">
            Post a job first, then invite professionals to apply.{" "}
            <button
              className="font-semibold text-link"
              onClick={() => {
                setInviting(null);
                goRoute("postjob");
              }}
            >
              Post a job
            </button>
          </p>
        )}
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </Page>
  );
}

/** Directory entries only show facts returned by the listing APIs. */
