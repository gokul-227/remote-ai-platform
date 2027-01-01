import type { ReactNode } from "react";
import { Btn, Ic } from "./rap_kit";

/** One block of a profile. The owner sees what is missing and can fill it here; visitors only see what exists. */
export function ProfileSection({
  title,
  id,
  edit,
  add,
  empty,
  children,
}: {
  title: string;
  id?: string;
  /** Opens the editor for this block; the owner only. */
  edit?: () => void;
  /** What the button says, for screen readers and while the block is empty. */
  add?: string;
  /** Why to fill it in. With this set, the block is empty. */
  empty?: string;
  children?: ReactNode;
}) {
  if (empty && !edit) return null;
  return (
    <section className="rap-pf-box" id={id} aria-label={title} data-empty={!!empty}>
      <header>
        <h2>{title}</h2>
        {edit && !empty && (
          <button type="button" className="rap-pf-edit" aria-label={`Edit ${title.toLowerCase()}`} onClick={edit}>
            <Ic n="edit" s={19} />
          </button>
        )}
      </header>
      {empty ? (
        <div className="rap-pf-empty">
          <p>{empty}</p>
          <Btn v="soft" icon="plus" onClick={edit}>
            {add ?? `Add ${title.toLowerCase()}`}
          </Btn>
        </div>
      ) : (
        children
      )}
    </section>
  );
}
