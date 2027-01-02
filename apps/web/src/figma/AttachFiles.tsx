"use client";
// Picking files for an application or a proposal: upload a new one or tick one that is already in Files.
import { useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "./live";
import { Ic, cx } from "./rap_kit";

type MyFile = { id: string; name: string; kind: string; mime?: string | null };
export const MAX_FILES = 3;

export function useAttachments() {
  const filesQ = useApi<MyFile[]>("/files", { view: "mine", sort: "updated", limit: 50 });
  const [added, setAdded] = useState<MyFile[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const files = [
    ...added,
    ...(filesQ.data ?? []).filter((f) => f.kind === "file" && !added.some((a) => a.id === f.id)),
  ];
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post<{ id: string }>("/files/upload", form);
      setAdded((list) => [{ id: data.id, name: file.name, kind: "file", mime: file.type }, ...list]);
      setPicked((ids) => [...ids, data.id].slice(-MAX_FILES));
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn’t upload that file."));
    } finally {
      setUploading(false);
    }
  };
  return { filesQ, files, picked, setPicked, uploading, error, upload };
}

export function AttachFiles({
  of: { filesQ, files, picked, setPicked, uploading, error, upload },
  button,
  label,
  disabled,
}: {
  of: ReturnType<typeof useAttachments>;
  button: string;
  label: string;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const full = picked.length >= MAX_FILES;
  return (
    <>
      <div className="rap-apply-files" data-testid="apply-attachments">
        <input
          ref={input}
          type="file"
          hidden
          aria-label={label}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            void upload(file);
          }}
        />
        <button
          type="button"
          className="rap-apply-upload"
          disabled={disabled || uploading || full}
          onClick={() => input.current?.click()}
        >
          <Ic n="upload" s={20} />
          {uploading ? "Uploading…" : button}
        </button>
        {files.slice(0, 20).map((f) => {
          const on = picked.includes(f.id);
          return (
            <label key={f.id} className={cx("rap-apply-file", on && "is-on")}>
              <input
                type="checkbox"
                checked={on}
                disabled={disabled || uploading || (!on && full)}
                onChange={() => setPicked((ids) => (on ? ids.filter((x) => x !== f.id) : [...ids, f.id]))}
              />
              <Ic n={on ? "check" : "file"} s={18} />
              <span>{f.name}</span>
            </label>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      {!!filesQ.error && (
        <button type="button" className="rap-link-btn" onClick={filesQ.reload}>
          Couldn’t load your files. Retry
        </button>
      )}
    </>
  );
}
