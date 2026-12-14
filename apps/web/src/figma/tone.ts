/** Each icon gets a stable colour tile (Facebook-style shortcuts), chosen from its icon name (0–7). */
export function navTone(icon: string): number {
  return [...icon].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 11) % 8;
}
