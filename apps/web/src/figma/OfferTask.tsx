"use client";

// Offer one of your project tasks to a professional. They accept or decline under Proposals and offers;
// offers you sent, with cancel, are on the same screen for your organisation.
import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "./live";
import { Btn, Field, Modal, inputCls } from "./rap_kit";

type Project = { id: string; title: string };
type Detail = { tasks: { id: string; title: string; status: string; assigned_user_id?: string | null }[] };

function OfferForm({ userId, name, onDone }: { userId: string; name: string; onDone: (title: string) => void }) {
  const projects = useApi<Project[]>("/projects", { limit: 100 });
  const [project, setProject] = useState("");
  const detail = useApi<Detail>(project ? `/projects/${project}` : null);
  const [task, setTask] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const open = (detail.data?.tasks ?? []).filter((t) => !t.assigned_user_id && t.status !== "COMPLETED");
  const list = Array.isArray(projects.data) ? projects.data : [];
  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await api.post(`/projects/tasks/${task}/offers`, { candidate_id: userId });
      onDone(open.find((t) => t.id === task)?.title ?? "the task");
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t send the offer."));
      setBusy(false);
    }
  };
  if (projects.error) return <p role="alert">We couldn’t load your projects.</p>;
  if (!projects.data) return <p>Loading your projects…</p>;
  if (!list.length)
    return (
      <p>
        You have no projects yet. <a href="#projects">Create a project</a> and add a task first.
      </p>
    );
  return (
    <div className="grid gap-3">
      <Field label="Project">
        <select
          className={inputCls}
          value={project}
          onChange={(e) => {
            setProject(e.target.value);
            setTask("");
          }}
        >
          <option value="">Choose a project</option>
          {list.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </Field>
      {project && detail.data && !open.length && <p>This project has no open task without a person on it.</p>}
      {open.length > 0 && (
        <Field label="Task">
          <select className={inputCls} value={task} onChange={(e) => setTask(e.target.value)}>
            <option value="">Choose a task</option>
            {open.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Btn type="button" disabled={!task || busy} onClick={() => void send()}>
          {busy ? "Sending…" : `Send offer to ${name}`}
        </Btn>
      </div>
    </div>
  );
}

export function OfferTask({ userId, name }: { userId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState("");
  return (
    <div className="mt-3">
      <Btn type="button" v="outline" full onClick={() => setOpen(true)}>
        Offer a project task
      </Btn>
      {sent && (
        <p role="status" className="mt-1 text-sm text-slate-600">
          Offer sent for “{sent}”. <a href="#taskmarket">See your offers</a>
        </p>
      )}
      {open && (
        <Modal open onClose={() => setOpen(false)} title={`Offer a task to ${name}`}>
          <OfferForm
            userId={userId}
            name={name}
            onDone={(title) => {
              setSent(title);
              setOpen(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
}
