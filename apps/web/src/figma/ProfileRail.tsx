import { navTone } from "./tone";
import { Av, Ic } from "./rap_kit";
import { goRoute, useApi } from "./live";
import { useAuth } from "@/lib/auth";

type Me = {
  headline?: string | null;
  primary_role?: string | null;
  location?: string | null;
};
type Views = { profile_views: { last_30_days: number }; post_views: { last_30_days: number } };
const LINKS: [route: string, label: string, icon: string][] = [
  ["home", "Dashboard", "chart"],
  ["assistant", "AI assistant", "spark"],
  ["saved", "Saved jobs", "bookmark"],
  ["applications", "Job tracker", "file"],
  ["groups", "Groups", "users"],
  ["events", "Events", "calendar"],
  ["files", "Files", "folder"],
  ["explore", "Explore everything", "compass"],
];

/** Home's left column (no card): the member, the places they return to, and their numbers. */
export function ProfileRail({ name, src, route: current }: { name: string; src?: string | null; route?: string }) {
  const { user } = useAuth();
  const p = useApi<Me>(user ? "/engineers/me" : null);
  const views = useApi<Views>(user ? "/analytics/me" : null);
  const conns = useApi<unknown[]>(user ? "/connections" : null, { status: "ACCEPTED", limit: 200 });
  const headline = p.data?.headline || p.data?.primary_role || "";
  const count = Array.isArray(conns.data) ? conns.data.length : null;
  const rows: [string, string, number | null | undefined][] = [
    ["profile", "Profile viewers", views.data?.profile_views?.last_30_days],
    ["profile", "Post impressions", views.data?.post_views?.last_30_days],
    ["network", "Connections", count],
  ];
  return (
    <div className="rap-prail">
      <nav className="rap-prail-links" aria-label="Your shortcuts">
        <button className="rap-prail-row" onClick={() => goRoute("profile")}>
          <span className="sr-only">View my profile: </span>
          <Av name={name} s={36} src={src} />
          <span className="rap-prail-text">
            {name}
            {headline && <small>{headline}</small>}
          </span>
        </button>
        {!p.loading && !headline && (
          <button className="rap-prail-row" onClick={() => goRoute(p.data ? "profile" : "onboarding")}>
            <span className="rap-prail-icon" aria-hidden="true">
              <Ic n="plus" s={20} />
            </span>
            Add your headline
          </button>
        )}
        {LINKS.map(([route, label, icon]) => (
          <button
            key={route}
            className="rap-prail-row"
            aria-current={route === current ? "page" : undefined}
            onClick={() => goRoute(route)}
          >
            <span className="rap-prail-icon" data-tone={navTone(icon)} aria-hidden="true">
              <Ic n={icon} s={20} />
            </span>
            {label}
          </button>
        ))}
      </nav>
      <section className="rap-prail-stats" aria-label="Your numbers">
        <h2>Your numbers</h2>
        {rows.map(([route, label, value]) => (
          <button key={label} className="rap-prail-stat" onClick={() => goRoute(route)}>
            <span>{label}</span>
            <b>{value == null ? "–" : value.toLocaleString()}</b>
          </button>
        ))}
      </section>
    </div>
  );
}
