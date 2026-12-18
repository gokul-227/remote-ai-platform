import { useState } from "react";
import { useApi } from "./live";
import { ErrorState, LoadingState } from "./rap_workkit";

type Reputation = {
  average_rating: number | null;
  rating_count: number;
  reviews: { id: string; rating: number; comment?: string }[];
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
        ) : q.data?.rating_count ? (
          <>
            <p>
              {q.data.average_rating} out of 5 · {q.data.rating_count} reviews
            </p>
            {q.data.reviews.map((r) => (
              <p key={r.id}>
                {r.rating} out of 5 {r.comment}
              </p>
            ))}
          </>
        ) : (
          <p>No reviews yet.</p>
        ))}
    </details>
  );
}
