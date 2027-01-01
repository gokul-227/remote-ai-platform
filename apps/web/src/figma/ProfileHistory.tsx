import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { Btn, Ic, Lg, Modal, inputCls } from "./rap_kit";
import { safeHref } from "./live";
import { ProfileSection } from "./ProfileSection";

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
  projects: {
    title: "Project name",
    description: "What you did",
    url: "Link",
    technologies: "Tools and skills, separated by commas",
  },
};
const HINT: Record<string, string> = { start_date: "Mar 2021", end_date: "Jun 2024", url: "https://" };
const COPY = {
  experience: { title: "Experience", one: "experience", why: "Show the roles you have held." },
  education: { title: "Education", one: "education", why: "Add a degree, course or training." },
  projects: { title: "Projects", one: "project", why: "Show work you are proud of, with a link if you have one." },
};
const list = (v: Row[string]) => (Array.isArray(v) ? v : []);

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
  const { title: name, one, why } = COPY[section];
  const keys = Object.keys(fields[section]);
  const open = (extra?: Row) => {
    setError("");
    setDraft(extra ? [...rows, extra] : rows);
  };
  const blank = (): Row => (work ? { start_date: "", end_date: null } : {});
  const update = (index: number, patch: Row) =>
    setDraft((d) => d && d.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const save = async () => {
    if (!draft || busy) return;
    if (draft.some((row) => !String(row[keys[0]] ?? "").trim() || !String(row[keys[1]] ?? "").trim())) {
      setError(
        work
          ? "Enter a job title and company."
          : section === "education"
            ? "Enter a degree and institution."
            : "Enter a project name and what you did.",
      );
      return;
    }
    if (!work && draft.some((row) => row.start_year && row.end_year && Number(row.end_year) < Number(row.start_year))) {
      setError("End year must be the same as or later than start year.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await api.put("/engineers/me", {
        [section]:
          section === "projects"
            ? draft.map((row) => ({
                ...row,
                url: String(row.url ?? "").trim() || null,
                technologies: (Array.isArray(row.technologies)
                  ? row.technologies
                  : String(row.technologies ?? "").split(",")
                )
                  .map((x) => x.trim())
                  .filter(Boolean),
              }))
            : draft,
      });
      setDraft(null);
      reload?.();
    } catch (e) {
      setError(extractErrorMessage(e, "Could not save your changes."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <ProfileSection
        title={name}
        id={`profile-${section}`}
        edit={reload && (() => open(rows.length ? undefined : blank()))}
        add={`Add ${one}`}
        empty={rows.length ? undefined : why}
      >
        <ol className="rap-pf-rows">
          {rows.map((row, i) => {
            const head =
              section === "education" ? [row.degree, row.field_of_study].filter(Boolean).join(", ") : row.title;
            const at = work ? row.company : section === "education" ? row.institution : null;
            const when = (
              work ? [row.start_date, row.is_current ? "Present" : row.end_date] : [row.start_year, row.end_year]
            )
              .filter(Boolean)
              .join(" – ");
            const href = section === "projects" ? safeHref(row.url as string) : undefined;
            return (
              <li key={i}>
                {at ? (
                  <Lg name={String(at)} s={52} r={16} />
                ) : (
                  <span className="rap-pf-mark">
                    <Ic n={section === "projects" ? "spark" : "file"} s={24} />
                  </span>
                )}
                <div>
                  <h3>
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {head} <Ic n="link" s={15} />
                      </a>
                    ) : (
                      head
                    )}
                  </h3>
                  {at && <p>{at}</p>}
                  {when && <small>{when}</small>}
                  {row.description && <p className="rap-pf-text">{row.description}</p>}
                  {list(row.technologies).length > 0 && (
                    <div className="rap-tm-skills">
                      {list(row.technologies).map((x) => (
                        <span key={x} className="no">
                          {x}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </ProfileSection>
      {draft && (
        <Modal
          open
          onClose={() => {
            if (!busy) setDraft(null);
          }}
          title={"Edit " + name.toLowerCase()}
        >
          <form
            className="rap-pf-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            {draft.map((row, i) => (
              <fieldset key={i} disabled={busy}>
                <legend>{String(row[keys[0]] ?? "") || `New ${one}`}</legend>
                {Object.entries(fields[section]).map(([key, label], j) => {
                  const year = key.endsWith("_year");
                  return (
                    <label key={key} data-wide={j < 2 || key === "description" || key === "technologies"}>
                      {label}
                      {key === "description" ? (
                        <textarea
                          className={inputCls}
                          rows={3}
                          required={j < 2}
                          value={String(row[key] ?? "")}
                          onChange={(e) => update(i, { [key]: e.target.value })}
                        />
                      ) : (
                        <input
                          className={inputCls}
                          type={year ? "number" : key === "url" ? "url" : "text"}
                          placeholder={HINT[key]}
                          required={j < 2}
                          disabled={key === "end_date" && !!row.is_current}
                          value={Array.isArray(row[key]) ? list(row[key]).join(", ") : String(row[key] ?? "")}
                          onChange={(e) =>
                            update(i, {
                              [key]: year ? (e.target.value ? Number(e.target.value) : null) : e.target.value,
                            })
                          }
                        />
                      )}
                    </label>
                  );
                })}
                {work && (
                  <label className="rap-pf-tick">
                    <input
                      type="checkbox"
                      checked={!!row.is_current}
                      onChange={(e) => update(i, { is_current: e.target.checked, end_date: null })}
                    />
                    I work here now
                  </label>
                )}
                <Btn type="button" v="ghost" onClick={() => setDraft(draft.filter((_, n) => n !== i))}>
                  Remove {one}
                </Btn>
              </fieldset>
            ))}
            {error && <p role="alert">{error}</p>}
            <footer>
              <Btn type="button" v="gray" icon="plus" disabled={busy} onClick={() => setDraft([...draft, blank()])}>
                Add {one}
              </Btn>
              <Btn type="submit" disabled={busy}>
                Save {section}
              </Btn>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
