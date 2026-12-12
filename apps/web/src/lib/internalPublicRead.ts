/** Runtime server credential. Never send it to the public API origin or browser. */
export function internalPublicReadHeaders(): Record<string, string> {
  const token = process.env.INTERNAL_PUBLIC_READ_TOKEN;
  if (typeof window !== "undefined" || !process.env.API_INTERNAL_URL || !token || token.length < 32) return {};
  return { "x-rap-public-read-token": token };
}
