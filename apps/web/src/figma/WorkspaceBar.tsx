import { useEffect, useRef } from "react";
import { Ic, cx } from "./rap_kit";

/** Every Workspace app: its route, name, icon, colour, and the other screens that belong to it. */
export const WORKSPACE_APPS: { route: string; label: string; icon: string; tone: string; also?: string[] }[] = [
  { route: "workspace", label: "Apps", icon: "waffle", tone: "home" },
  { route: "projects", label: "Boards", icon: "columns", tone: "boards", also: ["backlog", "timeline", "project"] },
  { route: "files", label: "Files", icon: "folder", tone: "files", also: ["sharedfile"] },
  { route: "docs", label: "Docs", icon: "file", tone: "docs" },
  { route: "sheets", label: "Sheets", icon: "grid", tone: "sheets" },
  { route: "slides", label: "Slides", icon: "play", tone: "slides" },
  { route: "browser", label: "Browser", icon: "globe", tone: "browser" },
  { route: "repos", label: "GitHub", icon: "code", tone: "github" },
  { route: "quality", label: "Code review", icon: "shieldcheck", tone: "review" },
];
export const isWorkspaceRoute = (r: string) => WORKSPACE_APPS.some((a) => a.route === r || a.also?.includes(r));

/** The app switcher across the top of Workspace. Each app owns the rest of the screen, including any sidebar. */
export function WorkspaceBar({ r, go }: { r: string; go: (route: string) => void }) {
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [r]);
  return (
    <nav className="rap-wsbar" aria-label="Workspace apps">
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
