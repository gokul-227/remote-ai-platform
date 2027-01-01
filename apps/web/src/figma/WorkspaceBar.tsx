import { useEffect, useRef } from "react";
import { Ic, cx } from "./rap_kit";

/** Every Workspace app: its route, name, icon, colour, and the other screens that belong to it. */
/** `kind` names what each app is, in the words people already use (issue tracker, word processor, ...). */
export const WORKSPACE_APPS: { route: string; label: string; kind: string; icon: string; tone: string; also?: string[] }[] = [
  { route: "workspace", label: "All tools", kind: "Every Workplace tool", icon: "waffle", tone: "home" },
  { route: "projects", label: "Projects", kind: "Issue tracker and boards", icon: "columns", tone: "boards", also: ["backlog", "timeline", "project"] },
  { route: "files", label: "Files", kind: "File manager", icon: "folder", tone: "files", also: ["sharedfile"] },
  { route: "docs", label: "Docs", kind: "Word processor", icon: "file", tone: "docs" },
  { route: "sheets", label: "Sheets", kind: "Spreadsheets", icon: "grid", tone: "sheets" },
  { route: "slides", label: "Slides", kind: "Presentations", icon: "play", tone: "slides" },
  { route: "browser", label: "Browser", kind: "In-app web browser", icon: "globe", tone: "browser" },
  { route: "repos", label: "GitHub", kind: "Repositories and commits", icon: "code", tone: "github" },
  { route: "quality", label: "Code review", kind: "Pull request review", icon: "shieldcheck", tone: "review" },
];
export const isWorkspaceRoute = (r: string) => WORKSPACE_APPS.some((a) => a.route === r || a.also?.includes(r));

/** The app switcher across the top of Workspace. Each app owns the rest of the screen, including any sidebar. */
export function WorkspaceBar({ r, go }: { r: string; go: (route: string) => void }) {
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [r]);
  return (
    <nav className="rap-wsbar" aria-label="Workplace apps">
      {WORKSPACE_APPS.map((a) => {
        const on = a.route === r || a.also?.includes(r);
        return (
          <button
            key={a.route}
            ref={on ? active : undefined}
            className={cx("rap-wsbar-app", on && "active")}
            aria-current={on ? "page" : undefined}
            onClick={() => go(a.route)}
          >
            <span className="rap-app-icon" data-app={a.tone}>
              <Ic n={a.icon} s={17} />
            </span>
            {a.label}
          </button>
        );
      })}
    </nav>
  );
}
