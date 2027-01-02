import { useState, type FormEvent } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { goRoute, useApi } from "./live";
import { Btn, Ic, Modal } from "./rap_kit";

type Board = { id: string; title?: string; name?: string; member_ids?: string[] };

/**
 * Turn a message into a task: pick the board, keep or shorten the words, add a due date if there is one.
 * The message text goes into the description with who wrote it, so the task says where it came from.
 * Used by direct messages and by channel messages alike.
 */
export function MakeTask({
  text,
  from,
  where,
  onClose,
}: {
  text: string;
  from?: string;
  where?: string;
  onClose: () => void;
}) {
  const boards = useApi<Board[]>("/projects");
  const list = boards.data ?? [];
  const firstLine = text.trim().split("\n")[0].slice(0, 200);
  const [title, setTitle] = useState(firstLine);
  const [description, setDescription] = useState(() => {
    const source = from && where ? `From ${from} in ${where}` : from ? `From ${from}` : "";
    return [source, text.trim()].filter(Boolean).join("\n\n");
  });
  const [board, setBoard] = useState("");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState<{ project: string; title: string } | null>(null);
  const chosen = board || list[0]?.id || "";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!chosen) return;
    if (!title.trim()) return setError("Give the task a name.");
    setBusy(true);
    setError("");
    try {
      await api.post("/projects/tasks", {
        project_id: chosen,
        title: title.trim(),
        description: description.trim(),
        ...(due ? { deadline: `${due}T12:00:00Z` } : {}),
      });
      setMade({ project: chosen, title: title.trim() });
    } catch (err) {
      setError(extractErrorMessage(err, "Couldn’t make the task. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={made ? "Task made" : "Make a task"}>
      <div className="rap-mk">
        {made ? (
          <div className="rap-mk-done" role="status">
            <span aria-hidden="true">
              <Ic n="check" s={28} />
            </span>
            <p>
              <b>{made.title}</b> is in To do.
            </p>
            <div>
              <Btn onClick={() => goRoute(`projects/${made.project}`)}>Open the board</Btn>
              <Btn v="gray" onClick={onClose}>
                Back to the chat
              </Btn>
            </div>
          </div>
        ) : boards.loading && !boards.data ? (
          <p role="status">Loading your boards…</p>
        ) : boards.error ? (
          <div role="alert">
            <p>Couldn’t load your boards.</p>
            <Btn onClick={boards.reload}>Try again</Btn>
          </div>
        ) : !list.length ? (
          <div className="rap-mk-done">
            <p>You have no board yet. Make one, then turn messages into its tasks.</p>
            <div>
              <Btn onClick={() => goRoute("projects")}>Make a board</Btn>
            </div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <label>
              <span>Task</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} />
            </label>
            <label>
              <span>Description</span>
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            <div className="rap-mk-row">
              <label>
                <span>Board</span>
                <select value={chosen} onChange={(e) => setBoard(e.target.value)}>
                  {list.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title || b.name || "Board"}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Due (optional)</span>
                <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              </label>
            </div>
            <p>Everyone on this board can see the task and description.</p>
            {error && (
              <p role="alert" className="rap-mk-error">
                {error}
              </p>
            )}
            <Btn type="submit" disabled={busy} c="rap-mk-go">
              {busy ? "Making…" : "Make task"}
            </Btn>
          </form>
        )}
      </div>
    </Modal>
  );
}
