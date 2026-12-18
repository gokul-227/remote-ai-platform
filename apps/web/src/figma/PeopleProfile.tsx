import { useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import type { MemberCard } from "./NetworkScreens";
import { goRoute, safeHref, useApi, timeAgo, isMember } from "./live";
import { Av, Card, Tabs } from "./rap_kit";
import { ErrorState, LoadingState } from "./States";

type Details = {
  bio?: string;
  cover_url?: string;
  skills?: string[];
  experience?: { title: string; company?: string; description?: string }[];
  projects?: { title: string; description?: string; url?: string; technologies?: string[] }[];
};
type Post = { id: string; author_id: string; company_id?: string; content: string; created_at: string };

function Activity({ id }: { id: string }) {
  const feed = useApi<{ posts: Post[] }>("/social/feed", { page: 1, page_size: 20 });
  const posts = feed.data?.posts?.filter((p) => p.author_id === id && !p.company_id) ?? [];
  return (
    <Card>
      <h2>Activity</h2>
      {feed.loading ? (
        <LoadingState text="Loading activity…" />
      ) : feed.error ? (
        <ErrorState title="Couldn’t load activity" onRetry={feed.reload} />
      ) : posts.length ? (
        posts.map((p) => (
          <article key={p.id}>
            <small>{timeAgo(p.created_at)}</small>
            <p className="whitespace-pre-line">{p.content}</p>
          </article>
        ))
      ) : (
        <p>No posts from this member in your recent feed.</p>
      )}
    </Card>
  );
}

function Projects({ details }: { details?: Details }) {
  return (
    <Card>
      <h2>Projects</h2>
      {details?.projects?.length ? (
        details.projects.map((p, i) => {
          const href = safeHref(p.url);
          return (
            <article key={i}>
              <strong>
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {p.title}
                  </a>
                ) : (
                  p.title
                )}
              </strong>
              <p>{p.description}</p>
              <small>{p.technologies?.join(" · ")}</small>
            </article>
          );
        })
      ) : (
        <p>No projects listed.</p>
      )}
    </Card>
  );
}

export function ProfileView({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [tab, set] = useState("Overview");
  const q = useApi<Details>(
    tab === "Projects" && isMember(user) && user?.has_professional_profile !== false ? "/engineers/me" : null,
  );
  if (!user || !isMember(user)) return children;
  return (
    <div className="people-profile">
      <Tabs label="My profile" items={["Overview", "Projects", "Activity"]} v={tab} set={set} />
      <div hidden={tab !== "Overview"}>{children}</div>
      {tab !== "Overview" && (
        <div className="people-columns">
          <div className="people-profile">
            {tab === "Projects" &&
              (q.loading ? (
                <LoadingState text="Loading projects…" />
              ) : q.error ? (
                <ErrorState title="Couldn’t load projects" onRetry={q.reload} />
              ) : (
                <Projects details={q.data} />
              ))}
            {tab === "Activity" && <Activity id={user.id} />}
          </div>
          <aside className="space-y-3">
            <Card>
              <h2>Contact</h2>
              <p>{user.full_name}</p>
              <p>{user.email}</p>
              <small>Only you can see your account email here.</small>
            </Card>
            <OtherMembers id={user.id} />
          </aside>
        </div>
      )}
    </div>
  );
}

export function OtherMembers({ id }: { id: string }) {
  const members = useApi<MemberCard[]>("/members", { limit: 5 });
  const rows = members.data?.filter((p) => p.id !== id).slice(0, 4);
  return (
    <Card>
      <h2>Other members</h2>
      {members.loading ? (
        <LoadingState text="Loading members…" />
      ) : members.error ? (
        <ErrorState title="Couldn’t load members" onRetry={members.reload} />
      ) : rows?.length ? (
        rows.map((p) => (
          <button key={p.id} className="other-member" onClick={() => goRoute("member/" + encodeURIComponent(p.id))}>
            <Av s={40} name={p.full_name} src={p.avatar_url} />
            <span>
              {p.full_name}
              <small>{p.headline}</small>
            </span>
          </button>
        ))
      ) : (
        <p>No other members to show.</p>
      )}
    </Card>
  );
}

export function useMemberDetails(profile?: string | null) {
  return useApi<Details>(profile ? "/engineers/" + encodeURIComponent(profile) : null);
}
export function MemberDetails({
  id,
  q,
  skills,
  location,
  joined,
}: {
  id: string;
  q: ReturnType<typeof useMemberDetails>;
  skills?: string[];
  location?: string | null;
  joined: string;
}) {
  const [tab, set] = useState("About");

  return (
    <div className="people-profile">
      <Tabs
        label="Member profile"
        items={["About", "Experience", "Skills", "Projects", "Activity"]}
        v={tab}
        set={set}
      />
      {tab === "Activity" ? (
        <Activity id={id} />
      ) : tab === "Skills" ? (
        <Card>
          <h2>Skills</h2>
          <p>{skills?.join(" · ") || "No skills listed."}</p>
        </Card>
      ) : q.loading ? (
        <LoadingState text="Loading profile…" />
      ) : q.error ? (
        <ErrorState title="Couldn’t load profile details" onRetry={q.reload} />
      ) : tab === "Projects" ? (
        <Projects details={q.data} />
      ) : tab === "Experience" ? (
        <Card>
          <h2>Experience</h2>
          {q.data?.experience?.length ? (
            q.data.experience.map((e, i) => (
              <article key={i}>
                <strong>{e.title}</strong>
                <p>{e.company}</p>
                <p>{e.description}</p>
              </article>
            ))
          ) : (
            <p>No work history listed.</p>
          )}
        </Card>
      ) : (
        <Card>
          <h2>About</h2>
          <p>{[location, joined].filter(Boolean).join(" · ")}</p>
          <p className="whitespace-pre-line">{q.data?.bio || "No summary yet."}</p>
        </Card>
      )}
    </div>
  );
}
