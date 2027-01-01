"use client";
// The pieces every account screen shares: a short coloured head, a switch that saves at once, and a card with an icon.
import { useId, type ReactNode } from "react";
import { Art, type ArtName } from "@/components/Art";
import { Ic } from "../rap_kit";

export function AccountPage({
  tone,
  title,
  sub,
  art,
  action,
  children,
}: {
  tone: "blue" | "violet" | "green" | "orange" | "pink" | "teal";
  title: string;
  sub?: string;
  art?: ArtName;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rap-gig rap-ac">
      <header className="rap-ac-hero" data-tone={tone}>
        <div>
          <h1>{title}</h1>
          {sub && <p>{sub}</p>}
          {action}
        </div>
        {art && <Art name={art} className="rap-ac-art" />}
      </header>
      {children}
    </div>
  );
}

/** One choice as a large switch. The checkbox stays a checkbox for keyboards and screen readers. */
export function SwitchCard({
  icon,
  tone = 0,
  title,
  text,
  on,
  busy,
  onChange,
}: {
  icon: string;
  tone?: number;
  title: string;
  text: string;
  on: boolean | null;
  busy?: boolean;
  onChange: (next: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="rap-ac-switch" data-on={on ? "" : undefined}>
      <span className="rap-ac-ic" data-tone={tone} aria-hidden="true">
        <Ic n={icon} s={26} />
      </span>
      <label htmlFor={id}>
        <b>{title}</b>
        <span id={`${id}-t`}>{text}</span>
      </label>
      <input
        id={id}
        type="checkbox"
        aria-label={title}
        aria-describedby={`${id}-t`}
        checked={!!on}
        disabled={on === null || busy}
        onChange={(e) => onChange(e.target.checked)}
      />
    </div>
  );
}

export function Tiles({ items }: { items: [route: string, icon: string, title: string, text: string][] }) {
  return (
    <ul className="rap-ac-tiles">
      {items.map(([route, icon, title, text], i) => (
        <li key={route} data-tone={i % 6}>
          <a href={`#${route}`}>
            <Ic n={icon} s={30} />
            <b>{title}</b>
            <span>{text}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
