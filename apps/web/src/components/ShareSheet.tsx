"use client";
import { useState } from "react";

export function ShareSheet({
  path,
  summary,
  label = "Share",
  result = false,
}: {
  path: string;
  summary: string;
  label?: string;
  result?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const url = open ? new URL(path, window.location.origin).href : "";
  const body = summary + "\n" + url;
  async function copy() {
    try {
      await navigator.clipboard.writeText(result ? body : url);
      setMessage("Copied");
    } catch {
      setMessage("Select the text to copy manually.");
    }
  }
  return (
    <div className="my-2 text-sm">
      <button
        type="button"
        className="rounded-full px-5 py-2 font-semibold text-white hover:brightness-110"
        style={{ background: "#1458cc" }}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setMessage("");
        }}
      >
        {label}
      </button>
      {open && (
        <div className="mt-2 rounded-xl border border-slate-300 bg-surface p-3">
          <p className="select-all break-all whitespace-pre-line">{body}</p>
          <div className="mt-3 flex flex-wrap items-center gap-4 font-semibold text-link">
            <button type="button" onClick={copy}>
              {result ? "Copy summary" : "Copy link"}
            </button>
            <a
              href={"mailto:?subject=" + encodeURIComponent("Remote AI Platform") + "&body=" + encodeURIComponent(body)}
            >
              Email
            </a>
            {typeof navigator.share === "function" && (
              <button
                type="button"
                onClick={() =>
                  navigator.share({ text: summary, url }).catch((e) => {
                    if (e.name !== "AbortError") setMessage("Try copying the link instead.");
                  })
                }
              >
                Share via device
              </button>
            )}
          </div>
          <span role="status">{message}</span>
        </div>
      )}
    </div>
  );
}
