import { Ic } from "./rap_kit";
import { goRoute } from "./live";

type Insight = { label: string; value: string | number; icon: string; tone: "blue" | "green" | "purple" | "orange" };
type LinkItem = { label: string; detail: string; icon: string; route: string; tone: Insight["tone"] };

/** A compact, data-led side panel shared by directory and profile pages. */
export function PageInsights({
  title,
  note,
  stats,
  links,
  art = "network",
}: {
  title: string;
  note: string;
  stats: Insight[];
  links: LinkItem[];
  art?: "network" | "events" | "companies" | "profile";
}) {
  const palette = art === "events" ? ["#00a3a3", "#31a24c"] : art === "companies" ? ["#f7b928", "#ff7a00"] : art === "profile" ? ["#e4405f", "#8b5cf6"] : ["#0866ff", "#8b5cf6"];
  return (
    <aside className="rap-insights-panel" aria-label={`${title} insights`}>
      <div className="rap-insights-art" aria-hidden="true">
        <svg viewBox="0 0 240 126">
          <defs><linearGradient id={`insight-${art}`} x1="0" x2="1"><stop stopColor={palette[0]} /><stop offset="1" stopColor={palette[1]} /></linearGradient></defs>
          <circle cx="122" cy="62" r="47" fill={`url(#insight-${art})`} />
          <circle cx="122" cy="62" r="32" fill="none" stroke="white" strokeWidth="3" opacity=".8" />
          <path d="M77 62h90M122 16c-20 18-21 73 0 92m0-92c20 18 21 73 0 92" fill="none" stroke="white" strokeWidth="3" opacity=".78" />
          <rect x="22" y="72" width="40" height="36" rx="12" fill="#f02849" />
          <circle cx="194" cy="28" r="14" fill="#f7b928" /><circle cx="192" cy="101" r="9" fill="#31a24c" />
          <path d="M34 88h16m-8-8v16" stroke="white" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
      <div className="rap-insights-title"><div><h2>{title}</h2><p>{note}</p></div><span className="rap-insights-mark"><Ic n="spark" s={17} /></span></div>
      <div className="rap-insights-stats">
        {stats.map((stat) => <div key={stat.label} data-tone={stat.tone}><span><Ic n={stat.icon} s={16} /></span><b>{stat.value}</b><small>{stat.label}</small></div>)}
      </div>
      <nav className="rap-insights-links" aria-label={`${title} shortcuts`}>
        {links.map((link) => <button key={link.label} onClick={() => goRoute(link.route)}><span data-tone={link.tone}><Ic n={link.icon} s={16} /></span><span><b>{link.label}</b><small>{link.detail}</small></span><Ic n="right" s={15} /></button>)}
      </nav>
    </aside>
  );
}
