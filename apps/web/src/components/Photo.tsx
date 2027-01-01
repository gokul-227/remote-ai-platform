/**
 * Decorative photo that fills its (positioned) card. CC0 files, listed in docs/design/IMAGE-SOURCES.md.
 * It sets a mood for a topic and is never presented as a member's, company's or event's own picture.
 */
export const PHOTOS = ["prism", "swirl", "palette", "glass", "supplies", "pair", "handshake", "notes", "watercolour", "skyline", "towers", "boardroom", "typing", "screen", "desk", "bright", "lamp", "plant", "signing", "blinds"] as const;
export type PhotoName = (typeof PHOTOS)[number];

const TOPICS: [RegExp, PhotoName[]][] = [
  [/design|creativ|art\b|brand|ux|ui\b|video|illustrat/i, ["palette", "watercolour", "swirl"]],
  [/data|machine|\bai\b|ml\b|scien|analyt|research|train/i, ["prism", "swirl", "blinds"]],
  [/develop|engineer|software|python|java|react|backend|frontend|cloud|devops|security/i, ["prism", "typing", "screen", "towers"]],
  [/sales|market|customer|support|account|success|growth/i, ["handshake", "pair", "supplies"]],
  [/people|talent|recruit|\bhr\b|hiring|community|meetup|network|group|circle/i, ["pair", "handshake", "boardroom"]],
  [/manag|product|project|lead|director|operat|plan|workshop/i, ["notes", "boardroom", "glass"]],
  [/writ|edit|content|translat|teach|learn|course/i, ["supplies", "desk", "plant"]],
  [/financ|legal|law|audit|tax/i, ["signing", "glass", "skyline"]],
];
const ANY: PhotoName[] = ["glass", "prism", "palette", "towers", "handshake", "swirl", "notes", "skyline", "watercolour", "pair"];

/** A fitting photo for a title; the same text always gets the same one. */
export function photoFor(text: string, seed = text): PhotoName {
  const set = TOPICS.find(([topic]) => topic.test(text))?.[1] ?? ANY;
  return set[[...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % set.length];
}

export function Photo({ name, sizes = "(max-width: 720px) 100vw, 480px", className }: { name: PhotoName; sizes?: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- pre-sized AVIF behind a card of fixed height, so nothing shifts
    <img className={className ? `rap-pic-photo ${className}` : "rap-pic-photo"} src={`/photos/${name}-640.avif`} srcSet={`/photos/${name}-640.avif 640w, /photos/${name}-1280.avif 960w`} sizes={sizes} alt="" loading="lazy" decoding="async" />
  );
}
