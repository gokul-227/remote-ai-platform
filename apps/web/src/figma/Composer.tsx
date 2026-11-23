import { Fragment, useRef, useState, type ReactNode } from "react";
import { Ic, cx } from "./rap_kit";
import { safeHref } from "./live";

/**
 * One message composer for channels, direct messages and comments (feature
 * inventory gap 4). Formatting is plain-text markup (**bold**, _italic_,
 * `code`, ``` blocks, "- " lists, [links](https://...)) so stored messages stay
 * text; <MessageText> renders it as elements, never as HTML.
 */
const EMOJI = ["👍", "🎉", "🙏", "👀", "✅", "😀"];

export function Composer({
  value,
  onChange,
  onSend,
  label,
  placeholder,
  sending = false,
  disabled = false,
  attach,
  compact = false,
  sendLabel = "Send message",
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  label: string;
  placeholder?: string;
  sending?: boolean;
  disabled?: boolean;
  attach?: ReactNode;
  compact?: boolean;
  sendLabel?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [emoji, setEmoji] = useState(false);
  const [tools, setTools] = useState(!compact);
  const wrap = (before: string, after = before, fallback = "text") => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const picked = value.slice(start, end) || fallback;
    onChange(value.slice(0, start) + before + picked + after + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + before.length, start + before.length + picked.length);
    });
  };
  const insert = (text: string) => {
    const el = ref.current;
    const at = el?.selectionStart ?? value.length;
    onChange(value.slice(0, at) + text + value.slice(at));
    requestAnimationFrame(() => el?.focus());
  };
  const tb = "grid h-8 min-w-8 place-items-center rounded px-1.5 text-sm text-slate-600 hover:bg-slate-100";
  return (
    <div className="rap-composer">
      {tools && (
        <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 px-1 pt-1">
          <button type="button" className={cx(tb, "font-bold")} aria-label="Bold" onClick={() => wrap("**")}>
            B
          </button>
          <button type="button" className={cx(tb, "italic")} aria-label="Italic" onClick={() => wrap("_")}>
            I
          </button>
          <button
            type="button"
            className={cx(tb, "line-through")}
            aria-label="Strikethrough"
            onClick={() => wrap("~~")}
          >
            S
          </button>
          <button type="button" className={tb} aria-label="Link" onClick={() => wrap("[", "](https://)", "link text")}>
            <Ic n="link" s={15} />
          </button>
          <button type="button" className={tb} aria-label="Bulleted list" onClick={() => insert("\n- ")}>
            <Ic n="list" s={15} />
          </button>
          <button type="button" className={cx(tb, "font-mono")} aria-label="Code" onClick={() => wrap("`")}>
            {"</>"}
          </button>
          <button
            type="button"
            className={cx(tb, "font-mono")}
            aria-label="Code block"
            onClick={() => wrap("\n```\n", "\n```\n", "code")}
          >
            {"{ }"}
          </button>
        </div>
      )}
      <textarea
        ref={ref}
        aria-label={label}
        rows={compact ? 1 : 2}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (value.trim() && !sending) onSend();
          }
        }}
        className="block max-h-48 min-h-10 w-full resize-y bg-transparent px-3 py-2 text-sm outline-none"
      />
      <div className="flex items-center gap-1 px-1 pb-1">
        <button
          type="button"
          className={tb}
          aria-label={tools ? "Hide formatting" : "Show formatting"}
          aria-pressed={tools}
          onClick={() => setTools(!tools)}
        >
          Aa
        </button>
        <div className="relative">
          <button
            type="button"
            className={tb}
            aria-label="Emoji"
            aria-expanded={emoji}
            onClick={() => setEmoji(!emoji)}
          >
            <Ic n="smile" s={16} />
          </button>
          {emoji && (
            <div className="absolute bottom-9 left-0 z-20 flex gap-1 rounded-lg border border-slate-200 bg-surface p-1 shadow-menu">
              {EMOJI.map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-label={`Insert ${e}`}
                  className="rounded p-1 text-lg hover:bg-slate-100"
                  onClick={() => {
                    insert(e);
                    setEmoji(false);
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
          )}
        </div>
        {attach}
        <span className="ml-auto hidden text-[11px] text-slate-500 sm:inline">Shift + Enter for a new line</span>
        <button
          type="button"
          aria-label={sendLabel}
          disabled={sending || disabled || !value.trim()}
          onClick={onSend}
          className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-white disabled:opacity-40"
        >
          <Ic n="send" s={16} />
        </button>
      </div>
    </div>
  );
}

// Inline markup: **bold**, _italic_, ~~strike~~, `code`, [text](https://...).
const INLINE = /(\*\*[^*\n]+\*\*|_[^_\n]+_|~~[^~\n]+~~|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\))/g;
function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const k = `${key}-${i}`;
    if (/^\*\*.+\*\*$/.test(part)) return <strong key={k}>{part.slice(2, -2)}</strong>;
    if (/^_.+_$/.test(part)) return <em key={k}>{part.slice(1, -1)}</em>;
    if (/^~~.+~~$/.test(part)) return <s key={k}>{part.slice(2, -2)}</s>;
    if (/^`.+`$/.test(part)) return <code key={k}>{part.slice(1, -1)}</code>;
    const link = part.match(/^\[(.+)\]\((.+)\)$/);
    if (link) {
      const href = safeHref(link[2]);
      return href ? (
        <a key={k} href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-link underline">
          {link[1]}
        </a>
      ) : (
        <Fragment key={k}>{link[1]}</Fragment>
      );
    }
    return <Fragment key={k}>{part}</Fragment>;
  });
}

/** Renders composer markup as elements (never HTML). */
export function MessageText({ text, c = "" }: { text: string; c?: string }) {
  const out: ReactNode[] = [];
  const parts = text.split(/```\n?([\s\S]*?)\n?```/);
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      out.push(
        <pre key={i} className="my-1 overflow-x-auto rounded-lg p-2 text-xs">
          <code>{part}</code>
        </pre>,
      );
      return;
    }
    const lines = part.split("\n");
    let list: string[] = [];
    const flush = (k: string) => {
      if (list.length)
        out.push(
          <ul key={k} className="list-disc pl-5">
            {list.map((l, n) => (
              <li key={n}>{inline(l, `${k}-${n}`)}</li>
            ))}
          </ul>,
        );
      list = [];
    };
    lines.forEach((l, n) => {
      if (l.startsWith("- ")) list.push(l.slice(2));
      else {
        flush(`${i}-l${n}`);
        if (l || n < lines.length - 1)
          out.push(
            <span key={`${i}-${n}`} className="block min-h-[1em]">
              {inline(l, `${i}-${n}`)}
            </span>,
          );
      }
    });
    flush(`${i}-end`);
  });
  return <div className={cx("break-words", c)}>{out}</div>;
}
