"use client";
import { useState } from "react";

export function Share({ url }: { url: string }) {
  const [message, set] = useState("");
  return <div className="my-4 flex flex-wrap gap-4 text-link">
    <button className="underline" onClick={async () => {
      try { await navigator.clipboard.writeText(url); set("Link copied."); }
      catch { set("Copy the address from your browser."); }
    }}>Copy link</button>
    <a className="underline" href={`https://wa.me/?text=${encodeURIComponent(url)}`}>WhatsApp</a>
    <a className="underline" href={`https://t.me/share/url?url=${encodeURIComponent(url)}`}>Telegram</a>
    <span role="status">{message}</span>
  </div>;
}
