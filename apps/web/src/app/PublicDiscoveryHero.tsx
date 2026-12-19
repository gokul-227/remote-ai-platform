import Link from "next/link";
import { Ic } from "@/figma/icons";

export function PublicDiscoveryHero({ title, eyebrow, description, stats, links = [], breadcrumbs = [] }: {
  title: string; eyebrow: string; description: string;
  stats: { label: string; value: string | number; icon: string; tone?: string }[];
  links?: { label: string; href: string }[];
  breadcrumbs?: [string, string][];
}) {
  return <section className="rap-pub-discovery" aria-label={title}>
    <div className="rap-pub-discovery-copy">{!!breadcrumbs?.length && <nav aria-label="Breadcrumb" className="rap-pub-discovery-crumbs">{breadcrumbs.map(([label, href], i) => <span key={href}>{i > 0 && <span aria-hidden="true"> / </span>}<Link href={href} aria-current={i === breadcrumbs.length - 1 ? "page" : undefined}>{label}</Link></span>)}</nav>}<span className="rap-pub-discovery-eyebrow"><Ic n="spark" s={15}/>{eyebrow}</span><h1>{title}</h1><p>{description}</p>
      <div className="rap-pub-discovery-stats">{stats.map((s) => <div key={s.label}><span data-tone={s.tone || "blue"}><Ic n={s.icon} s={17}/></span><b>{s.value}</b><small>{s.label}</small></div>)}</div>
      {!!links.length && <nav aria-label={`${title} links`}>{links.map((l) => <Link key={l.href} href={l.href}>{l.label}<Ic n="right" s={15}/></Link>)}</nav>}
    </div>
    <div className="rap-pub-discovery-art" aria-hidden="true"><svg viewBox="0 0 240 170"><defs><linearGradient id="pub-globe" x1="0" x2="1"><stop stopColor="#00a3a3"/><stop offset=".55" stopColor="#0866ff"/><stop offset="1" stopColor="#8b5cf6"/></linearGradient></defs><circle cx="121" cy="82" r="58" fill="url(#pub-globe)"/><path d="M64 82h114M121 24c-25 22-25 92 0 116m0-116c25 22 25 92 0 116M80 49c23 13 59 13 82 0m-82 66c23-13 59-13 82 0" fill="none" stroke="white" strokeWidth="3" opacity=".8"/><rect x="19" y="91" width="43" height="42" rx="13" fill="#f02849"/><path d="M30 104h21m-10-10v21" stroke="white" strokeWidth="3" strokeLinecap="round"/><circle cx="191" cy="34" r="14" fill="#f7b928"/><circle cx="198" cy="132" r="9" fill="#31a24c"/><path d="M186 34h10m-5-5v10" stroke="white" strokeWidth="2"/></svg></div>
  </section>;
}
