import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Card, Modal, inputCls } from "./rap_kit";

type Row = Record<string, string | number | boolean | string[] | null>;
const fields = {
  experience: {
    title: "Job title",
    company: "Company",
    start_date: "Start date",
    end_date: "End date",
    description: "Description",
  },
  education: {
    degree: "Degree",
    institution: "Institution",
    field_of_study: "Field of study",
    start_year: "Start year",
    end_year: "End year",
  },
};

export function ProfileHistory({
  section,
  rows,
  reload,
}: {
  section: keyof typeof fields;
  rows: Row[];
  reload?: () => void;
}) {
  const [draft, setDraft] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const work = section === "experience";
  const name = work ? "Experience" : "Education";
  const update = (index: number, patch: Row) =>
    setDraft((d) => d && d.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const save = async () => {
    if (!draft || busy) return;
    if (
      draft.some(
        (row) =>
          !String(row[work ? "title" : "degree"] ?? "").trim() ||
          !String(row[work ? "company" : "institution"] ?? "").trim(),
      )
    ) {
      setError(work ? "Enter a job title and company." : "Enter a degree and institution.");
      return;
    }
    if (!work && draft.some((row) => row.start_year && row.end_year && Number(row.end_year) < Number(row.start_year))) {
      setError("End year must be the same as or later than start year.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await api.put("/engineers/me", { [section]: draft });
      setDraft(null);
      reload?.();
    } catch (e) {
      setError(extractErrorMessage(e, "Could not save your changes."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card c="rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{name}</h2>
        {reload && (
          <Btn
            sm
            v="outline"
            icon="edit"
            onClick={() => {
              setError("");
              setDraft(rows);
            }}
          >
            Edit {section}
          </Btn>
        )}
      </div>
      {!rows.length && <p className="mt-2 text-sm text-slate-500">No {section} added yet.</p>}
      {rows.map((row, i) => (
        <div key={i} className="mt-4 break-words">
          <b>{work ? row.title : [row.degree, row.field_of_study].filter(Boolean).join(", ")}</b>
          <p>{work ? row.company : row.institution}</p>
          <p className="text-sm text-slate-500">
            {(work ? [row.start_date, row.is_current ? "Present" : row.end_date] : [row.start_year, row.end_year])
              .filter(Boolean)
              .join(" – ")}
          </p>
          {row.description && <p>{row.description}</p>}
        </div>
      ))}
      {draft && (
        <Modal
          open
          onClose={() => {
            if (!busy) setDraft(null);
          }}
          title={"Edit " + section}
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            {draft.map((row, i) => (
              <fieldset key={i} className="space-y-2 border-b pb-3" disabled={busy}>
                <legend>
                  {name} {i + 1}
                </legend>
                {Object.entries(fields[section]).map(([key, label], j) => {
                  const year = key.endsWith("_year");
                  return (
                    <label key={key} className="block text-sm">
                      {label}
                      <input
                        className={inputCls}
                        type={year ? "number" : "text"}
                        required={j < 2}
                        disabled={key === "end_date" && !!row.is_current}
                        value={String(row[key] ?? "")}
                        onChange={(e) =>
                          update(i, {
                            [key]: year ? (e.target.value ? Number(e.target.value) : null) : e.target.value,
                          })
                        }
                      />
                    </label>
                  );
                })}
                {work && (
                  <label className="block">
                    <input
                      type="checkbox"
                      checked={!!row.is_current}
                      onChange={(e) => update(i, { is_current: e.target.checked, end_date: null })}
                    />{" "}
                    Current role
                  </label>
                )}
                <button type="button" onClick={() => setDraft(draft.filter((_, n) => n !== i))}>
                  Remove {section}
                </button>
              </fieldset>
            ))}
            {error && <p role="alert">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDraft([...draft, work ? { start_date: "", end_date: null } : {}])}
              >
                Add {section}
              </button>
              <button disabled={busy} className="font-semibold text-link" type="submit">
                Save {section}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  );
}
