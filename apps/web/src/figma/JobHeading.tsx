import { geography, workStyle } from "@/lib/workStyle";
import { safeHref, toFigmaJob, type ApiJob } from "./live";
import { Ic, Lg, Tag, RichText } from "./rap_kit";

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
  const workplace = workStyle(job);
  const logo = safeHref(job.company_logo);
  const facts: [icon: string, label: string, value: string | undefined | null][] = [
    ["wallet", "Pay", fj.pay || "Not stated"],
    ["pin", "Where", workplace || geography(job)],
    ["chart", "Level", fj.lvl],
    ["clock", "Type", [fj.type, job.timeline].filter(Boolean).join(" · ")],
    ["globe", "Time zone", job.remote_preference === "Any" ? "Any time zone" : job.remote_preference],
  ];
  return (
    <div className="rap-post-heading">
      <div className="rap-post-co">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" />
        ) : (
          <Lg name={fj.co} s={60} r={18} />
        )}
        <div>
          <p className="rap-post-co-name">{fj.co}</p>
          <p className="rap-job-detail-meta">
            {[
              geography(job),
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
      <Title className="rap-post-title">{fj.t}</Title>
      {!!job.promotions?.length && (
        <div className="flex flex-wrap gap-2">
          {job.promotions.map((label) => (
            <Tag key={label} v="blue">
              {label}
            </Tag>
          ))}
        </div>
      )}
      <ul className="rap-post-facts" aria-label="Job highlights">
        {facts
          .filter(([, , value]) => value)
          .map(([icon, label, value]) => (
            <li key={label} data-fact={label}>
              <Ic n={icon} s={20} />
              <span>{label}</span>
              <b>{value}</b>
            </li>
          ))}
      </ul>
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
