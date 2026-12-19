import type { ReactNode } from "react";
import { Ic } from "./rap_kit";

/** Original vector scene for empty discovery and directory states. */
export function FriendlyEmpty({
  title,
  body,
  icon = "spark",
  tone = "blue",
  action,
}: {
  title: string;
  body: string;
  icon?: string;
  tone?: "blue" | "green" | "purple" | "orange";
  action?: ReactNode;
}) {
  return (
    <section className="rap-friendly-empty" data-tone={tone} aria-label={title}>
      <svg className="rap-friendly-empty-art" viewBox="0 0 220 132" role="img" aria-label="Colourful illustration">
        <defs><linearGradient id="empty-scene" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#0866ff"/><stop offset=".55" stopColor="#8b5cf6"/><stop offset="1" stopColor="#00a3a3"/></linearGradient></defs>
        <ellipse cx="110" cy="116" rx="77" ry="10" fill="#dce6f6"/>
        <circle cx="110" cy="60" r="43" fill="url(#empty-scene)"/>
        <path d="M69 60h82M110 18c-18 17-18 67 0 84m0-84c18 17 18 67 0 84M81 36c17 10 41 10 58 0m-58 48c17-10 41-10 58 0" fill="none" stroke="white" strokeWidth="3" opacity=".8"/>
        <rect x="22" y="67" width="42" height="39" rx="12" fill="#f02849"/><path d="M34 79h18m-9-8v17" stroke="white" strokeWidth="3" strokeLinecap="round"/>
        <path d="M163 83h32v23h-32z" fill="#f7b928"/><path d="M168 89h22m-22 6h15" stroke="white" strokeWidth="3" strokeLinecap="round"/>
        <circle cx="46" cy="31" r="8" fill="#31a24c"/><circle cx="181" cy="36" r="10" fill="#ff7a00"/><path d="m178 36 2 2 4-5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round"/>
      </svg>
      <span className="rap-friendly-empty-icon" data-tone={tone}><Ic n={icon} s={19} /></span>
      <h2>{title}</h2><p>{body}</p>{action && <div className="rap-friendly-empty-action">{action}</div>}
    </section>
  );
}
