import { useEffect, useRef, useState } from "react";
import { Ic, cx } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { safeHref } from "./live";

/** Raster formats only; the API refuses anything else for posts. */
export const POST_IMAGE_ACCEPT = "image/jpeg,image/png,image/gif,image/webp";

export type PostImageDraft = { fileId: string; preview: string; name: string };

/**
 * "Add image" for post composers: uploads through the existing /files/upload
 * (its size, type and quota limits apply) and hands back the file id to send
 * as `image_file_id`.
 */
export function PostImagePicker({
  value,
  onChange,
  disabled,
  disabledReason,
  open = false,
}: {
  value: PostImageDraft | null;
  onChange: (v: PostImageDraft | null) => void;
  disabled?: boolean;
  disabledReason?: string;
  /** Ask for the picture at once: the composer was opened with "Photo". */
  open?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (open) input.current?.click();
  }, [open]);
  useEffect(() => () => void (value && URL.revokeObjectURL?.(value.preview)), [value]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    if (!POST_IMAGE_ACCEPT.split(",").includes(file.type)) {
      setError("Choose a JPEG, PNG, GIF or WebP image.");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const r = await api.post<{ id: string }>("/files/upload", form);
      onChange({ fileId: r.data.id, preview: URL.createObjectURL?.(file) ?? "", name: file.name });
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn't upload that image."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      {value ? (
        <div className="relative inline-block">
          {value.preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.preview} alt={value.name} className="max-h-60 rounded-lg border border-slate-200" />
          )}
          <button
            type="button"
            aria-label="Remove image"
            onClick={() => onChange(null)}
            className="absolute right-2 top-2 rounded-full bg-surface p-1 text-slate-600 shadow"
          >
            <Ic n="x" s={14} />
          </button>
        </div>
      ) : (
        <>
          <input
            ref={input}
            type="file"
            accept={POST_IMAGE_ACCEPT}
            aria-label="Image file"
            className="sr-only"
            onChange={(e) => pick(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={disabled || busy}
            title={disabled ? disabledReason : undefined}
            onClick={() => input.current?.click()}
            className={cx(
              "rap-add-image inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100",
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
          >
            <Ic n="image" s={16} c="text-link" />
            {busy ? "Uploading…" : "Add image"}
          </button>
          {disabled && disabledReason && <span className="text-xs text-slate-500">{disabledReason}</span>}
        </>
      )}
      {error && (
        <p role="alert" className="text-xs text-[var(--rap-danger-text)]">
          {error}
        </p>
      )}
    </div>
  );
}

/** A post's image in the feed and on company pages. */
export function PostImageView({ src, alt }: { src?: string | null; alt?: string }) {
  const href = safeHref(src);
  if (!href) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={href}
      alt={alt || "Post image"}
      loading="lazy"
      className="block max-h-[520px] w-full border-y border-slate-200 bg-slate-50 object-contain"
    />
  );
}
