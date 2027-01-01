import { ProgressRing } from "@/components/Motion";
import { Ic } from "./rap_kit";

export type JobMatchData = {
  overall_score: number;
  skill_score: number;
  experience_score: number;
  timezone_score: number;
  compensation_score: number;
  availability_score?: number;
  role_score?: number;
  remote_score?: number;
  matching_skills?: string[];
  missing_skills?: string[];
  reasoning?: string | null;
};

/** How well a job fits: one ring, what you already have, what is missing, and the parts behind the number. */
export function JobMatch({
  m,
  onAddSkills,
  missingLabel = "Missing from your profile",
}: {
  m: JobMatchData;
  onAddSkills?: () => void;
  missingLabel?: string;
}) {
  const parts: [string, number | undefined][] = [
    ["Skills", m.skill_score],
    ["Experience", m.experience_score],
    ["Time zone", m.timezone_score],
    ["Pay", m.compensation_score],
    ["Availability", m.availability_score],
    ["Role", m.role_score],
    ["Remote", m.remote_score],
  ];
  return (
    <div className="rap-fit">
      <ProgressRing
        pct={Math.round(m.overall_score)}
        size={96}
        stroke={9}
        title={`${Math.round(m.overall_score)}% match`}
        label={`${Math.round(m.overall_score)}%`}
      />
      <div className="rap-fit-body">
        {!!m.matching_skills?.length && (
          <div>
            <h4>Matching skills</h4>
            <ul>{m.matching_skills.slice(0, 8).map((s) => <li key={s} data-have><Ic n="check" s={14} />{s}</li>)}</ul>
          </div>
        )}
        {!!m.missing_skills?.length && (
          <div>
            <h4>{missingLabel}</h4>
            <ul>{m.missing_skills.slice(0, 8).map((s) => <li key={s}>{s}</li>)}</ul>
            {onAddSkills && <button type="button" className="rap-link-btn" onClick={onAddSkills}>Have these? Add them</button>}
          </div>
        )}
      </div>
      <dl className="rap-fit-parts">
        {parts.filter(([, v]) => typeof v === "number").map(([l, v]) => (
          <div key={l}>
            <dt>{l}</dt>
            <dd><i style={{ width: `${Math.round(v!)}%` }} /><span>{Math.round(v!)}%</span></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
