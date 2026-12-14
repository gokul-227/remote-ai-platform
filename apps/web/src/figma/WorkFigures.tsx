import { Ic } from "./icons";

export type Figure = {
  icon: string;
  label: string;
  value: string | number;
  /** Colour tile (rap_shell navTone palette, 0–7). */
  tone: number;
  onClick?: () => void;
};

/** A row of headline figures with colour icon tiles (v6, D-35): hiring dashboard, job postings. */
export function WorkFigures({ label, items }: { label: string; items: Figure[] }) {
  return (
    <div className="rap-codash-figures" role="group" aria-label={label} data-count={items.length}>
      {items.map((f) => {
        const body = (
          <>
            <span className="rap-nav-icon rap-tool-tile" data-tone={f.tone} aria-hidden>
              <Ic n={f.icon} s={20} />
            </span>
            <span className="min-w-0">
              <b className="block truncate">{typeof f.value === "number" ? f.value.toLocaleString() : f.value}</b>
              <small>{f.label}</small>
            </span>
          </>
        );
        return f.onClick ? (
          <button key={f.label} type="button" className="rap-codash-figure" onClick={f.onClick}>
            {body}
          </button>
        ) : (
          <div key={f.label} className="rap-codash-figure">
            {body}
          </div>
        );
      })}
    </div>
  );
}
