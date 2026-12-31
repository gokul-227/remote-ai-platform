"use client";

// One screening question as the applicant answers it (RAP-F-058): text, a choice, a number, yes/no, or
// one of their own files. The server checks every answer again.
export type ScreeningQ = {
  id: string;
  question: string;
  required?: boolean;
  type?: "text" | "choice" | "number" | "yes_no" | "file";
  options?: string[];
  min_value?: number | null;
  max_value?: number | null;
};

export function ScreeningField({
  q,
  value,
  onChange,
  files = [],
  className = "",
}: {
  q: ScreeningQ;
  value: string;
  onChange: (v: string) => void;
  files?: { id: string; name: string }[];
  className?: string;
}) {
  const required = q.required !== false;
  const common = { required, "aria-required": required, "aria-label": q.question, className } as const;
  switch (q.type) {
    case "choice":
      return (
        <select {...common} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {(q.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    case "yes_no":
      return (
        <select {...common} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      );
    case "number":
      return (
        <input
          {...common}
          type="number"
          inputMode="decimal"
          min={q.min_value ?? undefined}
          max={q.max_value ?? undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "file":
      return files.length ? (
        <select {...common} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose one of your files…</option>
          {files.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      ) : (
        <p className="text-sm text-slate-500">Upload a file in Files to answer this question.</p>
      );
    default:
      return (
        <textarea {...common} rows={2} maxLength={2000} value={value} onChange={(e) => onChange(e.target.value)} />
      );
  }
}
