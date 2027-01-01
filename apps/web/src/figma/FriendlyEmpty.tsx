import type { ReactNode } from "react";
import { Ic } from "./rap_kit";
import { Art, artForIcon } from "@/components/Art";

/** Empty discovery and directory states: the product picture that matches the icon. */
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
      <Art name={artForIcon(icon)} className="rap-friendly-empty-art rap-empty-art" />
      <span className="rap-friendly-empty-icon" data-tone={tone}><Ic n={icon} s={19} /></span>
      <h2>{title}</h2><p>{body}</p>{action && <div className="rap-friendly-empty-action">{action}</div>}
    </section>
  );
}
