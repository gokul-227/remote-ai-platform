// Owner decision OD-1: only reviews linked to a signed contract or a hire on the
// platform count toward the trust score. The others stay visible with this note.
export const REVIEW_NOT_COUNTED =
  "Not linked to a contract on Remote AI Platform, so it doesn't count toward the trust score.";

export function ReviewTrustNote({ review }: { review: { counts_toward_trust?: boolean } }) {
  if (review.counts_toward_trust !== false) return null;
  return <p className="mt-1 text-xs text-slate-500">{REVIEW_NOT_COUNTED}</p>;
}
