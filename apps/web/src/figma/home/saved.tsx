import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { toFigmaJob } from "../live";
import { Lg, Btn, Notice } from "../rap_kit";
import { openJob, Empty, LoadError, Loading } from "./shared";
import { Applications } from "./applications";

export function Saved() {
  return <Applications initial="Saved" />;
}

export function SavedList({
  q,
  onRemove,
}: {
  onRemove: () => void;
  q: { data?: any[] | null; loading: boolean; error?: unknown; reload: () => void };
}) {
  const rows = (q.data ?? []).map(toFigmaJob);
  const [notice, setNotice] = useState("");
  const failed = !q.loading && !!q.error;
  return (
    <>
      <div className="rap-myjobs-list">
        {q.loading && <Loading text="Loading your saved jobs…" />}
        {failed && <LoadError what="your saved jobs" onRetry={q.reload} />}
        {rows.map((j) => (
          <div key={j.id} className="rap-myjobs-row">
            <div className="flex flex-wrap items-center gap-3">
              <Lg name={j.co} s={56} r={4} />
              <div className="rap-myjobs-main">
                <button className="rap-myjobs-title" onClick={() => openJob(j.id)}>
                  {j.t}
                </button>
                <p className="text-sm text-slate-500">{[j.co, j.pay].filter(Boolean).join(" · ")}</p>
              </div>
              <Btn onClick={() => openJob(j.id)}>View job</Btn>
              <Btn
                v="gray"
                onClick={async () => {
                  try {
                    await api.delete(`/saved-jobs/${j.id}`);
                    setNotice("Job removed from saved jobs.");
                    onRemove();
                  } catch (e) {
                    setNotice(extractErrorMessage(e, "We couldn’t remove that job. Please try again."));
                  }
                }}
              >
                Remove
              </Btn>
            </div>
          </div>
        ))}
        {!q.loading && !failed && !rows.length && <Empty text="Your saved jobs will appear here" />}
      </div>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </>
  );
}
