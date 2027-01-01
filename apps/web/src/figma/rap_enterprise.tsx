import { Art, PLACE_CAT, type ArtName } from "@/components/Art";
import { HELP_FAQ } from "./legal_content";
import { useState, type ReactNode } from "react";
import { Ic, Btn, Card } from "./rap_kit";
import { useAuth } from "@/lib/auth";
import { goRoute } from "./live";
const go = (r: string) => {
  goRoute(r);
};
function Page({
  title,
  sub,
  action,
  children,
  art = "work",
}: {
  title: string;
  sub: string;
  action?: ReactNode;
  children: ReactNode;
  art?: ArtName;
}) {
  return (
    <div className="v2-page">
      <header className="v2-page-head rap-head-visual" data-cat={PLACE_CAT[art]}>
        <div className="rap-head-copy">
          <h1>{title}</h1>
          <p>{sub}</p>
        </div>
        {action && <div className="rap-head-actions">{action}</div>}
        <Art name={art} className="rap-head-art" />
      </header>
      {children}
    </div>
  );
}
export function HelpCenter() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const articles = HELP_FAQ;
  const results = articles.filter((a) => a.join(" ").toLowerCase().includes(q.toLowerCase()));
  return (
    <Page art="help" title="Help center" sub="Answers for your account, your opportunities and your work.">
      <Card c="mb-4">
        <h2>Find the answer you need</h2>
        <p className="mb-3 mt-1 text-sm text-slate-500">Search guidance or choose a frequently visited setting.</p>
        <input
          className="h-10 w-full rounded-full bg-slate-100 px-4 text-sm"
          aria-label="Search help articles"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search help articles"
        />
        <div className="rap-setting-tiles">
          {(
            [
              ["explore", "compass", "Explore everything", "Every feature and what it is for"],
              ["settings", "settings", "Account preferences", "Name, theme and notifications"],
              ["security", "lock", "Security & verification", "Sessions, devices and blocking"],
              ["support", "chat", "Support tickets", "Ask our team and follow replies"],
            ] as const
          ).map(([to, icon, label, desc]) => (
            <button key={to} onClick={() => go(to)}>
              <span className="rap-fb-chip" aria-hidden>
                <Ic n={icon} s={18} />
              </span>
              <span>
                {label}
                <small className="rap-fb-desc">{desc}</small>
              </span>
              <Ic n="right" s={16} />
            </button>
          ))}
        </div>
      </Card>
      <Card>
        <h2 className="mb-2">Help articles</h2>
        <div className="v2-help-list">
          {results.map(([title, body]) => (
            <details key={title} className="border-b border-slate-200">
              <summary className="cursor-pointer py-3 font-semibold">{title}</summary>
              <p className="pb-3 text-slate-600">{body}</p>
            </details>
          ))}
          {!results.length && (
            <div className="py-4">
              <p className="text-sm text-slate-500">No matching articles. Try a different search or contact support.</p>
              <Btn c="mt-3" onClick={() => setQ("")}>
                Clear search
              </Btn>
            </div>
          )}
        </div>
      </Card>
      <div className="v2-section mt-6">
        <h2>Manage your account</h2>
        <div className="v2-row-actions">
          <Btn v="outline" onClick={() => go("security")}>
            Security
          </Btn>
          <Btn v="outline" onClick={() => go("settings")}>
            Preferences
          </Btn>
          {!user && <Btn v="outline" onClick={() => go("login")}>Sign in</Btn>}
        </div>
      </div>
    </Page>
  );
}
