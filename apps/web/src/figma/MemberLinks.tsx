import { Ic } from "./icons";

const destinations = {
  groups: ["Groups", "users"],
  events: ["Events", "calendar"],
  network: ["My network", "users"],
  invitations: ["Invitations", "file"],
  engineers: ["Find people", "user"],
  companies: ["Company pages", "building"],
  talent: ["Find freelancers", "target"],
  saved: ["Saved jobs", "bookmark"],
  applications: ["Job tracker", "board"],
  recs: ["Recommended jobs", "spark"],
  contracts: ["Your contracts", "file"],
  workspace: ["Workspace", "board"],
  earnings: ["Payment records", "wallet"],
  settings: ["Settings", "settings"],
} as const;

type Destination = keyof typeof destinations;

/** Contextual shortcuts use the same hash routes as goRoute, with native link behavior. */
export function MemberLinks({ label, routes }: { label: string; routes: Destination[] }) {
  return (
    <nav className="rap-member-links" aria-label={label}>
      {routes.map((route) => {
        const [text, icon] = destinations[route];
        return (
          <a key={route} href={`#${route}`}>
            <Ic n={icon} s={17} />
            {text}
          </a>
        );
      })}
    </nav>
  );
}
