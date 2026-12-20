import { safeHref, toFigmaJob, type ApiJob } from "./live";
import { Lg, Tag, RichText } from "./rap_kit";

export function JobHeading({
  job,
  as: Title = "h1",
}: {
  /** "h2" when the posting is shown inside another page (the preview while writing a job). */
  as?: "h1" | "h2";
  job: ApiJob & {
    workplace_type?: string | null;
    applicant_count?: number;
    timeline?: string | null;
    remote_preference?: string | null;
  };
}) {
  const fj = toFigmaJob(job);
  const workplace =
    job.workplace_type === "hybrid"
      ? "Hybrid"
      : job.workplace_type === "onsite"
        ? "On-site"
        : job.workplace_type === "remote"
          ? "Remote"
          : job.is_remote == null
            ? null
            : job.is_remote
              ? "Remote"
              : "On-site";
  const terms = [job.timeline, job.remote_preference === "Any" ? "Any time zone" : job.remote_preference]
    .filter(Boolean)
    .join(" · ");
  const logo = safeHref(job.company_logo);
  return (
    <div className="rap-post-heading">
      <div className="flex items-center gap-3">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="h-12 w-12 rounded-lg object-contain" src={logo} alt="" />
        ) : (
          <Lg name={fj.co} />
        )}
        <div>
          <p className="font-semibold">{fj.co}</p>
          <p className="text-sm text-slate-500">
            {[
              job.location,
              fj.post && "Posted " + fj.post,
              fj.easy &&
                typeof job.applicant_count === "number" &&
                job.applicant_count + " applicant" + (job.applicant_count === 1 ? "" : "s"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      <Title className="my-3 text-2xl font-bold">{fj.t}</Title>
      <div className="flex flex-wrap gap-2">
        {job.promotions?.map((label) => (
          <Tag key={label} v="blue">
            {label}
          </Tag>
        ))}
        {[...new Set([fj.type, fj.lvl, fj.pay, workplace])].filter(Boolean).map((x) => (
          <Tag key={x} v="gray">
            {x}
          </Tag>
        ))}
      </div>
      {terms && <p className="mt-2 text-sm">{terms}</p>}
    </div>
  );
}

export function JobBody({ job }: { job: ApiJob }) {
  return (
    <>
      <RichText text={job.description || "No description provided."} />
      {!!job.skills?.length && (
        <>
          <h3 className="mb-2 mt-5 text-[17px] font-bold">Skills</h3>
          <div className="flex flex-wrap gap-2">
            {job.skills.map((skill) => (
              <Tag key={skill} v="gray">
                {skill}
              </Tag>
            ))}
          </div>
        </>
      )}
    </>
  );
}
