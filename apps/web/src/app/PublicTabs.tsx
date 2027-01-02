"use client";

import { usePathname } from "next/navigation";
import Link from "@/components/QuietLink";
import { NavIc } from "@/figma/icons";

/** The five places, named and ordered as in the app itself, so joining changes nothing in the menu. */
export const MAIN_SECTIONS: [label: string, href: string, icon: string][] = [
  ["Home", "/", "home"],
  ["People", "/people", "users"],
  ["Jobs", "/remote-jobs", "briefcase"],
  ["Freelance", "/freelance", "dollar"],
  ["Workplace", "/workplace", "board"],
];

const JOBS = /^\/(remote-jobs|jobs|work-from-home-jobs|homeoffice-jobs|ai-training-jobs|remote-work|remote-salaries)(\/|$)/;

/** The place a public page belongs to; help, legal and guide pages belong to none. */
export function placeOf(path: string): string {
  if (path === "/") return "Home";
  if (/^\/remote-jobs\/freelance(\/|$)/.test(path)) return "Freelance";
  if (JOBS.test(path)) return "Jobs";
  return /^\/(people|companies|groups|events|posts)(\/|$)/.test(path) ? "People" : "";
}

export function PublicTabs() {
  const here = placeOf(usePathname() ?? "");
  return (
    <ul className="rap-pub-sections">
      {MAIN_SECTIONS.map(([label, href, icon]) => (
        <li key={href}>
          <Link
            href={href}
            aria-current={here === label ? "page" : undefined}
            className="focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sky"
          >
            <NavIc n={icon} s={22} on={here === label} />
            <span>{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
