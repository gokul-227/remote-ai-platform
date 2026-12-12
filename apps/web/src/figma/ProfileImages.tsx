import { useRef, useState } from "react";
import { Ic, cx } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { POST_IMAGE_ACCEPT } from "./PostImage";

type Kind = "cover" | "photo";

const ENDPOINT: Record<Kind, string> = { cover: "/engineers/me/cover", photo: "/auth/me/photo" };
const LABEL: Record<Kind, { set: string; change: string; remove: string }> = {
  cover: { set: "Add cover image", change: "Change cover image", remove: "Remove cover image" },
  photo: { set: "Add profile photo", change: "Change profile photo", remove: "Remove profile photo" },
};

/**
 * Cover image or profile photo for the member's own profile. Uploads through
 * /files/upload (its size, type and quota limits apply), then points the
 * profile at the file; the API serves it only through a checked redirect.
 */
export function ProfileImageControl({
  kind,
  hasImage,
  onChanged,
  className,
}: {
  kind: Kind;
  hasImage: boolean;
  onChanged: (message: string) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const labels = LABEL[kind];

  const save = async (fileId: string | null, done: string) => {
    await api.put(ENDPOINT[kind], { file_id: fileId });
    onChanged(done);
  };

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
      const up = await api.post<{ id: string }>("/files/upload", form);
      await save(up.data.id, kind === "cover" ? "Cover image updated" : "Profile photo updated");
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn't upload that image."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const remove = async () => {
    setError("");
    setBusy(true);
    try {
      await save(null, kind === "cover" ? "Cover image removed" : "Profile photo removed");
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn't remove that image."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cx("flex flex-wrap items-center gap-2", className)}>
      <input
        ref={input}
        type="file"
        accept={POST_IMAGE_ACCEPT}
        aria-label={kind === "cover" ? "Cover image file" : "Profile photo file"}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => pick(e.target.files?.[0])}
      />
      <button
        type="button"
        disabled={busy}
        aria-busy={busy}
        onClick={() => input.current?.click()}
        className="inline-flex items-center gap-1.5 rounded-full bg-surface/95 px-3 py-1.5 text-sm font-semibold text-slate-800 shadow hover:bg-surface disabled:opacity-60"
      >
        <Ic n={kind === "cover" ? "image" : "edit"} s={15} />
        {busy ? "Saving…" : hasImage ? labels.change : labels.set}
      </button>
      {hasImage && !busy && (
        <button
          type="button"
          onClick={remove}
          className="rounded-full bg-surface/95 px-3 py-1.5 text-sm font-semibold text-slate-700 shadow hover:bg-surface"
        >
          {labels.remove}
        </button>
      )}
      {error && (
        <p role="alert" className="w-full rounded bg-surface/95 px-2 py-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
