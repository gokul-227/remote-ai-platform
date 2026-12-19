import Link from "next/link";
import type { ReactNode } from "react";
import { RemoteGlobeIllustration } from "@/components/Illustrations";

const EXPLORE: [string, string, string][] = [
  ["/remote-jobs", "Remote jobs", "blue"],
  ["/remote-jobs/in", "Jobs by country", "green"],
  ["/remote-jobs/at", "Companies hiring", "orange"],
  ["/remote-salaries", "Remote salaries", "purple"],
  ["/guides", "Remote work guides", "pink"],
];

/** Main column plus a side column, so wide screens are used and every public page leads somewhere. */
export function PublicWithRail({ here, children, extra }: { here: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="rap-with-rail">
      <div className="min-w-0">{children}</div>
      <aside className="rap-rail" aria-label="Explore Remote AI Platform">
        <section className="rap-rail-join">
          <RemoteGlobeIllustration />
          <h2>One account for remote work</h2>
          <p>Save jobs, build your profile and work with your team. Free to join.</p>
          <Link href="/#register">Join for free</Link>
        </section>
        {extra}
        <section className="rap-rail-card">
          <h2>Explore</h2>
          <ul>
            {EXPLORE.filter(([href]) => href !== here).map(([href, label, tone]) => (
              <li key={href}><Link href={href} data-tone={tone}>{label}</Link></li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
