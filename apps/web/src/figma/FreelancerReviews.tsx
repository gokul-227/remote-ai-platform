import { useState } from "react";
import { ReviewTrustNote } from "./review_trust_note";
import { useApi } from "./live";
import { ErrorState, LoadingState } from "./rap_workkit";

type Reputation = {
  average_rating: number | null;
  rating_count: number;
  reviews: { id: string; rating: number; comment?: string; counts_toward_trust?: boolean }[];
};

// Load reviews on demand so the directory needs only one profile request per page.
export function FreelancerReviews({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const q = useApi<Reputation>(open ? "/projects/reputation/" + encodeURIComponent(userId) : null);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="rap-link-btn">Reviews</summary>
      {open &&
        (q.loading ? (
          <LoadingState label="Loading reviews…" />
        ) : q.error ? (
          <ErrorState title="Couldn’t load reviews" onRetry={q.reload} />
        ) : q.data?.reviews.length ? (
          <>
            <p>
              {q.data.rating_count
                ? `${q.data.average_rating} out of 5 · ${q.data.rating_count} contract-linked reviews`
                : "No contract-linked reviews yet"}
            </p>
            {q.data.reviews.map((r) => (
              <div key={r.id}>
                <p>
                  {r.rating} out of 5 {r.comment}
                </p>
                <ReviewTrustNote review={r} />
              </div>
            ))}
          </>
        ) : (
          <p>No reviews yet.</p>
        ))}
    </details>
  );
}
