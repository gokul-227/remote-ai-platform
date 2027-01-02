import type { Metadata } from "next";
import { ShareButtons } from "@/figma/ShareButtons";
import { ViewBeacon } from "@/figma/Analytics";
import { socialMetadata } from "@/lib/share";
import Link from "@/components/QuietLink";
import { notFound } from "next/navigation";
import { ActionLink, Breadcrumbs, PublicFrame } from "../../PublicChrome";
import { breadcrumbJsonLd } from "@/lib/brand";
import { fetchPost, ldJson } from "@/lib/publicPages";
import { SITE_URL, snippet, summary } from "@/lib/site";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await fetchPost((await params).id);
  if (!p) return { title: "Post not found | Remote AI Platform", robots: { index: false } };
  const by = p.author.name || "A member";
  const title = `${by} on Remote AI Platform: “${summary(p.content, 60)}”`;
  const description = snippet(
    p.content,
    `A post by ${by} on Remote AI Platform, the network for remote jobs and freelance work.`,
  );
  return {
    title,
    description,
    alternates: { canonical: `/posts/${p.id}` },
    ...socialMetadata({ title, description, path: `/posts/${p.id}`, type: "article" }),
  };
}

export default async function PostPage({ params }: Props) {
  const p = await fetchPost((await params).id);
  if (!p) notFound();
  const by = p.author.name || "A member";
  return (
    <PublicFrame>
      <ViewBeacon kind="post" id={p.id} />
      <Breadcrumbs
        trail={[
          ["Remote AI Platform", "/"],
          ["Post", `/posts/${p.id}`],
        ]}
      />
      <article className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <header className="mb-4 break-words">
          <h1 className="sr-only">Post by {by}</h1>
          {p.author.profile_id ? (
            <Link href={`/people/${p.author.profile_id}`} className="font-bold hover:underline">
              {by}
            </Link>
          ) : (
            <b>{by}</b>
          )}
          {p.author.headline && <p className="text-sm text-slate-600">{p.author.headline}</p>}
          <time dateTime={p.created_at} className="text-xs text-slate-500">
            {new Date(p.created_at).toISOString().slice(0, 10)}
          </time>
        </header>
        <p className="break-words whitespace-pre-line text-[17px]">{p.content}</p>
        {p.image_url?.startsWith("https://") || p.image_url?.startsWith("http://") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.image_url}
            alt={`Image shared by ${by}`}
            className="mt-4 max-h-[560px] w-full rounded-lg object-contain"
          />
        ) : null}
        <p className="mt-4 text-sm text-slate-500">
          {p.like_count} likes · {p.comment_count} comments
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <ActionLink href="/#feed" primary>
            Like
          </ActionLink>
          <ActionLink href="/#feed">Comment</ActionLink>
        </div>
        <div className="mt-4">
          <ShareButtons
            url={`${SITE_URL || "https://remoteaiplatform.com"}/posts/${p.id}`}
            title={`${by} on Remote AI Platform`}
            label="Share post"
          />
        </div>
      </article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: ldJson([
            breadcrumbJsonLd(SITE_URL || "https://remoteaiplatform.com", [
              ["Remote AI Platform", "/"],
              ["Post", `/posts/${p.id}`],
            ]),
            {
              "@context": "https://schema.org",
              "@type": "SocialMediaPosting",
              headline: summary(p.content, 110),
              articleBody: p.content,
              datePublished: p.created_at,
              url: `${SITE_URL}/posts/${p.id}`,
              author: {
                "@type": "Person",
                name: by,
                url: p.author.profile_id ? `${SITE_URL}/people/${p.author.profile_id}` : undefined,
              },
              interactionStatistic: [
                {
                  "@type": "InteractionCounter",
                  interactionType: "https://schema.org/LikeAction",
                  userInteractionCount: p.like_count,
                },
                {
                  "@type": "InteractionCounter",
                  interactionType: "https://schema.org/CommentAction",
                  userInteractionCount: p.comment_count,
                },
              ],
            },
          ]),
        }}
      />
    </PublicFrame>
  );
}
