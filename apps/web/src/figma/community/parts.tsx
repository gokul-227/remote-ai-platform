"use client";
// Shared by events and groups: the coloured head with search, invite a person, and "are you sure" for big steps.
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import api, { extractErrorMessage } from "@/lib/api";
import { Art, type ArtName } from "@/components/Art";
import { Btn, Ic, Modal } from "../rap_kit";
import { PeoplePicker } from "../inbox/PeoplePicker";
import { startConversation } from "../inbox/Messages";

export const toneOf = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 6;

export function CommunityHead({
  tone,
  title,
  sub,
  art,
  search,
  action,
}: {
  tone: string;
  title: string;
  sub: string;
  art: ArtName;
  search: { label: string; value: string; onChange: (v: string) => void };
  action: ReactNode;
}) {
  return (
    <header className="rap-ac-hero rap-cm-head" data-tone={tone}>
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
        <div className="rap-cm-do">
          <label>
            <Ic n="search" s={22} />
            <input
              type="search"
              aria-label={search.label}
              placeholder={search.label}
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
            />
          </label>
          {action}
        </div>
      </div>
      <Art name={art} className="rap-ac-art" />
    </header>
  );
}

export function Pills({
  label,
  items,
  value,
  onPick,
}: {
  label: string;
  items: (readonly [string, string])[];
  value: string;
  onPick: (v: string) => void;
}) {
  return (
    <div className="rap-gig-time" role="group" aria-label={label}>
      {items.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** Sends the link as a normal message, so the other person finds it in their messages. */
export function InviteButton({
  text,
  v = "gray",
  onNotice,
}: {
  text: string;
  v?: string;
  onNotice: (t: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState<string[]>([]);
  return (
    <>
      <Btn v={v} icon="send" onClick={() => setOpen(true)}>
        Invite people
      </Btn>
      {/* Outside the coloured panel the button may sit in, so the window keeps its own colours. */}
      {open &&
        createPortal(
          <PeoplePicker
            title="Invite people"
            action="Invite"
            exclude={asked}
            onClose={() => setOpen(false)}
            onPick={async (p) => {
              try {
                await api.post(`/conversations/${await startConversation(p.id)}/messages`, { content: text });
                setAsked((old) => [...old, p.id]);
                onNotice(`Invitation sent to ${p.name}.`);
              } catch (e) {
                onNotice(extractErrorMessage(e, `Couldn’t invite ${p.name}. Please try again.`));
              }
            }}
          />,
          document.querySelector(".rap-cm") ?? document.body,
        )}
    </>
  );
}

export function Sure({
  title,
  text,
  yes,
  no = "Go back",
  busy,
  onYes,
  onClose,
}: {
  title: string;
  text: string;
  yes: string;
  no?: string;
  busy?: boolean;
  onYes: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open onClose={onClose} title={title}>
      <p>{text}</p>
      <div className="rap-gig-acts rap-cm-sure">
        <Btn v="gray" onClick={onClose}>
          {no}
        </Btn>
        <Btn v="danger" disabled={busy} onClick={onYes}>
          {yes}
        </Btn>
      </div>
    </Modal>
  );
}
