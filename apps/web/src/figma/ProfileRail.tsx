import { Av, Ic } from "./rap_kit";
import { goRoute, useApi } from "./live";
import { useAuth } from "@/lib/auth";

type Me = {
  headline?: string | null;
  primary_role?: string | null;
  location?: string | null;
  cover_url?: string | null;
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
];

/** Home's left column: the member's own card, their numbers, and the places they return to. */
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
      <section className="rap-prail-card" aria-label="Your profile">
        <div
          className="rap-prail-cover"
          style={p.data?.cover_url ? { backgroundImage: `url(${JSON.stringify(p.data.cover_url)})` } : undefined}
        />
        <button className="rap-prail-who" onClick={() => goRoute("profile")}>
          <span className="sr-only">View my profile: </span>
          <Av name={name} s={72} src={src} />
          <b>{name}</b>
          {headline && <span>{headline}</span>}
          {p.data?.location && <small>{p.data.location}</small>}
        </button>
        {!p.loading && !headline && (
          <button className="rap-prail-cta" onClick={() => goRoute(p.data ? "profile" : "onboarding")}>
            <Ic n="plus" s={16} /> Add your headline
          </button>
        )}
        <div className="rap-prail-stats">
          {rows.map(([route, label, value]) => (
            <button key={label} onClick={() => goRoute(route)}>
              <span>{label}</span>
              <b>{value == null ? "–" : value.toLocaleString()}</b>
            </button>
          ))}
        </div>
      </section>
      <nav className="rap-prail-card rap-prail-links" aria-label="Your items">
        {LINKS.map(([route, label, icon]) => (
          <button key={route} aria-current={route === current ? "page" : undefined} onClick={() => goRoute(route)}>
            <Ic n={icon} s={18} />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
