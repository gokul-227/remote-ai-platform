import { Photo } from "@/components/Photo";
import { UpgradeLink } from "./rap_billing";
import { useEffect, useId, useRef, useState } from "react";
import { Ic, Btn, Card, Tag, Modal, Field, inputCls, Notice, cx } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, safeHref, statusOf } from "./live";
import { Page, Empty, Failed, human, openExternal } from "./collab_shared";
import { sure } from "./sure";

/* Collaboration screens: meetings, the assistant and milestone
   deliverables. All data is live; links from users go through safeHref and
   open with noopener so a destination page can never reach this app. */

/* ---------------- Deliverables (shown on a contract) ---------------- */

interface Deliverable {
  id: string;
  milestone_id: string;
  kind: "CODE" | "DOCUMENT" | "DEMO";
  title: string;
  notes: string | null;
  version: number;
  status: string;
  review_note: string | null;
  repo_url: string | null;
  branch: string | null;
  commit_sha: string | null;
  commit_check: string | null;
  file_name: string | null;
  file_size: number | null;
  demo_url: string | null;
  environment: string | null;
  created_at: string;
}

const DSTATUS: Record<string, string> = {
  SUBMITTED: "blue",
  CHANGES_REQUESTED: "amber",
  ACCEPTED: "green",
  WITHDRAWN: "gray",
};

export function Deliverables({
  contractId,
  party,
  active,
  milestones,
}: {
  contractId: string;
  party: "client" | "worker" | null;
  active: boolean;
  milestones: { id: string; title: string; status: string }[];
}) {
  const q = useApi<Deliverable[]>(party ? `/contracts/${contractId}/deliverables` : null);
  const [adding, setAdding] = useState<{ kind: string; supersedes?: Deliverable } | null>(null);
  const [previewing, setPreviewing] = useState<Deliverable | null>(null);
  const [viewing, setViewing] = useState<Deliverable | null>(null);
  const [changing, setChanging] = useState<Deliverable | null>(null);
  const [changes, setChanges] = useState("");
  const [msg, setMsg] = useState("");
  if (!party) return null;
  const review = async (d: Deliverable, decision: string, note: string | null = null) => {
    try {
      await api.post(`/contracts/${contractId}/deliverables/${d.id}/review`, { decision, note });
      setMsg(decision === "ACCEPTED" ? "Deliverable accepted." : "Change request sent.");
      q.reload();
    } catch (e) {
      setMsg(extractErrorMessage(e, "Couldn’t save your review."));
    }
  };
  const download = async (d: Deliverable) => {
    try {
      const r = await api.get<{ url: string }>(`/contracts/${contractId}/deliverables/${d.id}/download`);
      openExternal(r.data.url);
    } catch (e) {
      setMsg(extractErrorMessage(e, "The file isn’t available right now."));
    }
  };
  const withdraw = async (d: Deliverable) => {
    if (!(await sure(`Withdraw “${d.title}”?`, "Withdraw", "The client can no longer review it."))) return;
    try {
      await api.post(`/contracts/${contractId}/deliverables/${d.id}/withdraw`);
      setMsg("Deliverable withdrawn.");
      q.reload();
    } catch (e) {
      setMsg(extractErrorMessage(e, "Couldn’t withdraw the deliverable."));
    }
  };
  const byMilestone = (id: string) => (q.data ?? []).filter((d) => d.milestone_id === id);
  return (
    <Card c="mt-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">Deliverables</h3>
        {party === "worker" && active && (
          <div className="flex flex-wrap gap-2">
            <Btn sm v="line" icon="code" onClick={() => setAdding({ kind: "code" })}>
              Code commit
            </Btn>
            <Btn sm v="line" icon="file" onClick={() => setAdding({ kind: "document" })}>
              Document
            </Btn>
            <Btn sm v="line" icon="link" onClick={() => setAdding({ kind: "demo" })}>
              Demo link
            </Btn>
          </div>
        )}
      </div>
      <p className="mb-3 text-xs text-slate-500">
        Accepting a deliverable records your review only. Payment happens directly between you, outside the platform.
      </p>
      {msg && <Notice text={msg} onDismiss={() => setMsg("")} />}
      {!active && <p className="text-sm text-slate-500">Deliverables open once both parties have signed.</p>}
      {!!q.error && !q.data && <Failed retry={q.reload} />}
      {milestones.map((ms) => (
        <div key={ms.id} className="border-t border-slate-100 py-2">
          <p className="text-sm font-semibold">
            {ms.title} <Tag>{human(ms.status)}</Tag>
          </p>
          {byMilestone(ms.id).length === 0 ? (
            <p className="text-xs text-slate-500">Nothing submitted yet.</p>
          ) : (
            <ul className="mt-1 grid gap-2">
              {byMilestone(ms.id).map((d) => (
                <li key={d.id} className="rounded-lg bg-slate-50 p-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Ic n={d.kind === "CODE" ? "code" : d.kind === "DOCUMENT" ? "file" : "link"} s={14} />
                    <strong>{d.title}</strong>
                    <span className="text-xs text-slate-500">v{d.version}</span>
                    <Tag t={DSTATUS[d.status]}>{human(d.status)}</Tag>
                  </div>
                  {d.kind === "CODE" && (
                    <p className="mt-1 font-mono text-xs break-all">
                      <a
                        className="text-link underline"
                        href={safeHref(`${d.repo_url}/commit/${d.commit_sha}`)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {d.repo_url?.replace("https://github.com/", "")}@{d.commit_sha?.slice(0, 12)}
                      </a>
                      {d.branch && ` (${d.branch})`}{" "}
                      {d.commit_check === "VERIFIED" && <Tag t="green">Found on GitHub</Tag>}
                      {d.commit_check === "NOT_FOUND" && <Tag t="amber">Not in a public repo</Tag>}
                      {d.commit_check === "UNVERIFIED" && <Tag>Not checked</Tag>}
                    </p>
                  )}
                  {d.kind === "DOCUMENT" && (
                    <button className="mt-1 text-xs text-link underline" onClick={() => download(d)}>
                      Download {d.file_name} ({Math.ceil((d.file_size ?? 0) / 1024)} KB)
                    </button>
                  )}
                  {d.kind === "DOCUMENT" && /\.(csv|txt|md)$/i.test(d.file_name ?? "") && (
                    <button className="ml-3 mt-1 text-xs text-link underline" onClick={() => setPreviewing(d)}>
                      Preview
                    </button>
                  )}
                  {d.kind === "DEMO" && (
                    <p className="mt-1 text-xs">
                      {d.environment && <Tag>{d.environment}</Tag>}{" "}
                      {canEmbed(d.demo_url) && (
                        <button className="mr-2 text-link underline" onClick={() => setViewing(d)}>
                          Open in demo viewer
                        </button>
                      )}
                      <a
                        className="text-link underline break-all"
                        href={safeHref(d.demo_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open demo in a new tab
                      </a>
                    </p>
                  )}
                  {d.notes && <p className="mt-1 whitespace-pre-line text-xs">{d.notes}</p>}
                  {d.review_note && <p className="mt-1 text-xs text-amber-700">Review: {d.review_note}</p>}
                  <div className="mt-2 flex gap-2">
                    {party === "client" && d.status === "SUBMITTED" && (
                      <>
                        <Btn sm v="green" onClick={() => review(d, "ACCEPTED")}>
                          Accept
                        </Btn>
                        <Btn sm v="line" onClick={() => (setChanges(""), setChanging(d))}>
                          Request changes
                        </Btn>
                      </>
                    )}
                    {party === "worker" && active && ["SUBMITTED", "CHANGES_REQUESTED"].includes(d.status) && (
                      <Btn sm v="ghost" onClick={() => setAdding({ kind: d.kind.toLowerCase(), supersedes: d })}>
                        Submit revision
                      </Btn>
                    )}
                    {party === "worker" && d.status === "SUBMITTED" && (
                      <Btn sm v="ghost" onClick={() => void withdraw(d)}>
                        Withdraw <span className="sr-only">{d.title}</span>
                      </Btn>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {changing && (
        <Modal open onClose={() => setChanging(null)} title={`Request changes: ${changing.title}`}>
          <div className="grid gap-3">
            <Field label="What needs to change?">
              <textarea
                className={inputCls}
                rows={4}
                maxLength={10000}
                value={changes}
                onChange={(e) => setChanges(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Btn v="gray" onClick={() => setChanging(null)}>
                Cancel
              </Btn>
              <Btn
                v="primary"
                disabled={!changes.trim()}
                onClick={() => {
                  setChanging(null);
                  void review(changing, "CHANGES_REQUESTED", changes.trim());
                }}
              >
                Send request
              </Btn>
            </div>
          </div>
        </Modal>
      )}
      {viewing && <DemoViewer deliverable={viewing} onClose={() => setViewing(null)} />}
      {previewing && (
        <PreviewModal contractId={contractId} deliverable={previewing} onClose={() => setPreviewing(null)} />
      )}
      {adding && (
        <SubmitDeliverable
          contractId={contractId}
          kind={adding.kind}
          supersedes={adding.supersedes}
          milestones={milestones.filter((m) => ["PENDING", "IN_PROGRESS", "DELIVERED"].includes(m.status))}
          onClose={() => setAdding(null)}
          onDone={() => {
            setAdding(null);
            setMsg("Deliverable submitted. The client has been notified.");
            q.reload();
          }}
        />
      )}
    </Card>
  );
}

function SubmitDeliverable({
  contractId,
  kind,
  supersedes,
  milestones,
  onClose,
  onDone,
}: {
  contractId: string;
  kind: string;
  supersedes?: Deliverable;
  milestones: { id: string; title: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [milestone, setMilestone] = useState(supersedes?.milestone_id ?? milestones[0]?.id ?? "");
  const [title, setTitle] = useState(supersedes?.title ?? "");
  const [notes, setNotes] = useState("");
  const [repo, setRepo] = useState(supersedes?.repo_url ?? "");
  const [branch, setBranch] = useState(supersedes?.branch ?? "");
  const [sha, setSha] = useState("");
  const [url, setUrl] = useState(supersedes?.demo_url ?? "");
  const [env, setEnv] = useState(supersedes?.environment ?? "staging");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const submit = async () => {
    setErr("");
    const base = `/contracts/${contractId}/deliverables`;
    const common = { milestone_id: milestone, title, notes: notes || null, supersedes_id: supersedes?.id ?? null };
    try {
      if (kind === "code")
        await api.post(`${base}/code`, { ...common, repo_url: repo, branch: branch || null, commit_sha: sha });
      else if (kind === "demo") await api.post(`${base}/demo`, { ...common, demo_url: url, environment: env || null });
      else {
        if (!file) {
          setErr("Choose a file.");
          return;
        }
        const form = new FormData();
        form.append("milestone_id", milestone);
        form.append("title", title);
        if (notes) form.append("notes", notes);
        if (supersedes) form.append("supersedes_id", supersedes.id);
        form.append("file", file);
        await api.post(`${base}/document`, form);
      }
      onDone();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t submit the deliverable."));
    }
  };
  const label = kind === "code" ? "code commit" : kind === "demo" ? "demo link" : "document";
  return (
    <Modal open onClose={onClose} title={supersedes ? `Revise: ${supersedes.title}` : `Submit a ${label}`}>
      <div className="grid gap-3">
        {!supersedes && (
          <Field label="Milestone">
            <select className={inputCls} value={milestone} onChange={(e) => setMilestone(e.target.value)}>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Title">
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} />
        </Field>
        {kind === "code" && (
          <>
            <Field label="GitHub repository">
              <input
                className={inputCls}
                placeholder="https://github.com/owner/repo"
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Branch (optional)">
                <input className={inputCls} value={branch} onChange={(e) => setBranch(e.target.value)} />
              </Field>
              <Field label="Full commit SHA">
                <input
                  className={`${inputCls} font-mono`}
                  value={sha}
                  onChange={(e) => setSha(e.target.value)}
                  maxLength={40}
                />
              </Field>
            </div>
            <CommitPicker
              onPick={(r, b, c) => {
                setRepo(r);
                setBranch(b);
                setSha(c);
              }}
            />
            <p className="text-xs text-slate-500">The deliverable stays tied to this exact commit.</p>
          </>
        )}
        {kind === "demo" && (
          <>
            <Field label="Demo URL">
              <input className={inputCls} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
            </Field>
            <Field label="Environment">
              <input className={inputCls} value={env} onChange={(e) => setEnv(e.target.value)} maxLength={50} />
            </Field>
          </>
        )}
        {kind === "document" && (
          <Field label="File (PDF, DOCX, PPTX, XLSX, TXT, MD or CSV, up to 15 MB)">
            <input
              type="file"
              accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="text-sm"
            />
          </Field>
        )}
        <Field label="Notes for the reviewer (optional)">
          <textarea className={`${inputCls} h-20 py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {err && (
          <p role="alert" className="text-sm text-red-600">
            {err}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Btn v="gray" onClick={onClose}>
            Cancel
          </Btn>
          <Btn onClick={submit}>Submit</Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Document preview (text/CSV only; nothing is executed) ---------------- */

function PreviewModal({
  contractId,
  deliverable,
  onClose,
}: {
  contractId: string;
  deliverable: Deliverable;
  onClose: () => void;
}) {
  const q = useApi<{ kind: "text" | "table"; text?: string; rows?: string[][]; truncated: boolean }>(
    `/contracts/${contractId}/deliverables/${deliverable.id}/preview`,
  );
  return (
    <Modal open onClose={onClose} title={`Preview: ${deliverable.file_name}`} w="max-w-4xl">
      {!!q.error && <p className="text-sm text-red-600">Preview isn’t available; download the file instead.</p>}
      {!q.data && !q.error && <p className="text-sm text-slate-500">Loading…</p>}
      {q.data?.kind === "text" && (
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap text-sm">{q.data.text}</pre>
      )}
      {q.data?.kind === "table" && (
        <div className="max-h-[60vh] overflow-auto">
          <table className="text-sm">
            <tbody>
              {q.data.rows!.map((r, i) => (
                <tr key={i} className={i === 0 ? "font-semibold" : ""}>
                  {r.map((c, j) => (
                    <td key={j} className="border border-slate-200 px-2 py-1">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.data?.truncated && (
        <p className="mt-2 text-xs text-slate-500">Showing the beginning only. Download for the full file.</p>
      )}
    </Modal>
  );
}

/* ---------------- Endorsements (on a professional's profile) ---------------- */

export function Endorsements({ userId, canEndorse, skills = [] }: { userId: string; canEndorse: boolean; skills?: string[] }) {
  const q = useApi<{ skill: string; count: number; endorsed_by_me: boolean }[]>(`/endorsements/${userId}`);
  const [err, setErr] = useState("");
  const toggle = async (skill: string, mine: boolean) => {
    try {
      if (mine) await api.delete(`/endorsements/${userId}/${encodeURIComponent(skill)}`);
      else await api.post("/endorsements", { user_id: userId, skill });
      setErr("");
      q.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t update the endorsement."));
    }
  };
  // The API keeps skills lower-case; show them as the profile spells them ("FastAPI", not "Fastapi").
  const label = (skill: string) => skills.find((k) => k.toLowerCase() === skill.toLowerCase()) ?? skill;
  const known = Array.isArray(q.data) ? q.data : [];
  const rows = [
    ...known.map((s) => ({ ...s, can: canEndorse })),
    // Skills the endorsement list does not know (yet) are still part of the profile.
    ...skills
      .filter((k) => !known.some((s) => s.skill.toLowerCase() === k.toLowerCase()))
      .map((skill) => ({ skill, count: 0, endorsed_by_me: false, can: false })),
  ].sort((a, b) => b.count - a.count);
  if (!rows.length) return null;
  return (
    <>
      <ul className="rap-pf-skills">
        {rows.map((s) => (
          <li key={s.skill} data-backed={s.count > 0}>
            <span>{label(s.skill)}</span>
            {s.count > 0 && (
              <small>
                {s.count} {s.count === 1 ? "endorsement" : "endorsements"}
              </small>
            )}
            {s.can && (
              <button
                type="button"
                aria-label={`${s.endorsed_by_me ? "Withdraw your endorsement of" : "Endorse"} ${label(s.skill)}`}
                aria-pressed={s.endorsed_by_me}
                onClick={() => toggle(s.skill, s.endorsed_by_me)}
              >
                <Ic n={s.endorsed_by_me ? "check" : "plus"} s={16} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEndorse && known.length > 0 && <p className="rap-pf-note">Worked together? Tap + to vouch for a skill.</p>}
      {err && (
        <p role="alert" className="text-red-700">
          {err}
        </p>
      )}
    </>
  );
}

/* ---------------- Sprints (on the project board) ---------------- */

interface SprintRow {
  id: string;
  name: string;
  goal: string | null;
  status: "PLANNED" | "ACTIVE" | "COMPLETED";
}

/* ---------------- Demo viewer: an in-app browser for live demos ---------------- */

/** Only https pages on other sites are embedded; our own domains never are. */
export function canEmbed(url: string | null | undefined): boolean {
  const href = safeHref(url);
  if (!href) return false;
  const u = new URL(href);
  return u.protocol === "https:" && !/(^|\.)remoteaiplatform\.com$/i.test(u.hostname);
}

function DemoViewer({ deliverable, onClose }: { deliverable: Deliverable; onClose: () => void }) {
  const href = safeHref(deliverable.demo_url)!;
  const [key, setKey] = useState(0);
  return (
    <Modal open onClose={onClose} title={deliverable.title} w="max-w-6xl">
      <div className="mb-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-sm">
        <Ic n="shield" s={14} />
        <span className="flex-1 truncate font-mono text-xs" title={href}>
          {href}
        </span>
        {deliverable.environment && <Tag>{deliverable.environment}</Tag>}
        <Btn sm v="ghost" onClick={() => setKey((k) => k + 1)}>
          Reload
        </Btn>
        <Btn sm v="line" onClick={() => openExternal(href)}>
          Open in new tab
        </Btn>
      </div>
      <iframe
        key={key}
        src={href}
        title={`Live demo: ${deliverable.title}`}
        className="h-[65vh] w-full rounded-lg border border-slate-200 bg-surface"
        sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        allow=""
      />
      <p className="mt-2 text-xs text-slate-500">
        The demo runs in an isolated frame and can’t see your account. If it stays blank, the site doesn’t allow
        embedding: use “Open in new tab”.
      </p>
    </Modal>
  );
}

/* ---------------- GitHub (the user's own account) ---------------- */

interface GhStatus {
  configured: boolean;
  connected: boolean;
  login: string | null;
  private_access: boolean;
}

export function GithubConnect() {
  const q = useApi<GhStatus>("/github/status");
  const [err, setErr] = useState("");
  const [result, setResult] = useState(() =>
    typeof window !== "undefined" ? /github=([a-z]+)/.exec(window.location.hash)?.[1] : undefined,
  );
  // GitHub sent the browser back with a one-time code: only the member who started
  // the connection can finish it, so the code is exchanged as the signed-in user.
  const reloadStatus = q.reload;
  const started = useRef(false);
  useEffect(() => {
    if (result !== "confirm" || started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.hash.split("?")[1] || "");
    const code = params.get("code");
    const state = params.get("state");
    const finish = (outcome: string) => {
      window.history.replaceState(null, "", `#settings?github=${outcome}`);
      setResult(outcome);
      reloadStatus();
    };
    if (!code || !state) {
      finish("failed");
      return;
    }
    api
      .post<{ result: string }>("/github/complete", { code, state })
      .then((r) => finish(r.data.result))
      .catch(() => finish("failed"));
  }, [result, reloadStatus]);
  const connect = async (access: "public" | "private") => {
    try {
      const r = await api.post<{ authorize_url: string }>(`/github/connect?access=${access}`);
      const href = safeHref(r.data.authorize_url);
      if (href && new URL(href).hostname === "github.com") window.location.assign(href);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t start the GitHub connection."));
    }
  };
  const s = q.data;
  return (
    <div className="rap-repository-settings">
      {result === "connected" && (
        <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">GitHub connected.</p>
      )}
      {result === "confirm" && <p className="mt-3 text-sm text-slate-500">Finishing the GitHub connection…</p>}
      {result && result !== "connected" && result !== "confirm" && (
        <p className="mt-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
          The GitHub connection didn’t finish ({result}). Try again.
        </p>
      )}
      <div className="rap-gh-card flex flex-wrap items-center gap-4 rounded-xl bg-surface p-5">
        <span className="rap-gh-mark" aria-hidden>
          <Ic n="code" s={26} />
        </span>
        <div className="min-w-0 flex-1">
          <b className="text-[17px]">GitHub</b>
          <p
            className="text-sm text-slate-500"
            data-state={q.error && !s ? "error" : !s ? "checking" : !s.configured ? "off" : s.connected ? "on" : "idle"}
          >
            {q.error && !s
              ? "Couldn’t check the GitHub connection."
              : !s
                ? "Checking…"
                : !s.configured
                  ? "Not available yet. We’re setting it up."
                  : s.connected
                    ? `Connected as @${s.login}${s.private_access ? " · private repositories allowed" : " · public repositories only"}`
                    : "Not connected"}
          </p>
        </div>
        {!!q.error && !s && (
          <Btn sm v="line" onClick={q.reload}>
            Try again
          </Btn>
        )}
        {s?.configured && !s.connected && (
          <>
            <Btn sm onClick={() => connect("public")}>
              Connect public repos
            </Btn>
            <Btn sm v="line" onClick={() => connect("private")}>
              Include private repos
            </Btn>
          </>
        )}
        {s?.connected && (
          <Btn
            sm
            v="line"
            onClick={async () => {
              try {
                await api.delete("/github/connection");
                setErr("");
              } catch (e) {
                setErr(extractErrorMessage(e, "Couldn’t disconnect GitHub. Try again."));
              }
              q.reload();
            }}
          >
            Disconnect
          </Btn>
        )}
      </div>
      {err && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {err}
        </p>
      )}
    </div>
  );
}

function CommitPicker({ onPick }: { onPick: (repo: string, branch: string, sha: string) => void }) {
  const status = useApi<GhStatus>("/github/status");
  const connected = !!status.data?.connected;
  const repos = useApi<{ full_name: string; html_url: string; default_branch: string; private: boolean }[]>(
    connected ? "/github/repos" : null,
  );
  const [repo, setRepo] = useState("");
  const chosen = (repos.data ?? []).find((r) => r.full_name === repo);
  const commits = useApi<{ sha: string; message: string; date: string }[]>(
    chosen ? `/github/repos/${chosen.full_name}/commits` : null,
    chosen ? { branch: chosen.default_branch } : undefined,
  );
  if (!connected)
    return (
      <p className="text-xs text-slate-500">
        Tip: connect GitHub in Settings → Connected accounts to pick a commit instead of pasting it.
      </p>
    );
  return (
    <div className="grid gap-2 rounded-lg border border-slate-200 p-2">
      <Field label="Pick from your GitHub">
        <select className={inputCls} value={repo} onChange={(e) => setRepo(e.target.value)}>
          <option value="">Choose a repository…</option>
          {(repos.data ?? []).map((r) => (
            <option key={r.full_name} value={r.full_name}>
              {r.full_name} {r.private ? "(private)" : ""}
            </option>
          ))}
        </select>
      </Field>
      {chosen && (
        <ul className="max-h-40 overflow-y-auto text-xs">
          {(commits.data ?? []).map((c) => (
            <li key={c.sha}>
              <button
                type="button"
                className="w-full rounded p-1 text-left hover:bg-slate-50"
                onClick={() => onPick(chosen.html_url, chosen.default_branch, c.sha)}
              >
                <span className="font-mono">{c.sha.slice(0, 8)}</span> {c.message}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export * from "./collab_channels";
export * from "./collab_meetings";
export { Meetings } from "./meetings/MeetingsPage";
export * from "./collab_browser";
