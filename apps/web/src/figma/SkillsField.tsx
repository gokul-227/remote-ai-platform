"use client";
import { uniqueSkills } from "./live";
import { Btn, Ic } from "./rap_kit";

/** What is typed but not added yet still counts: nobody loses a skill by not pressing Enter. */
export const withTyped = (skills: string[], text: string): string[] =>
  uniqueSkills([...skills, ...text.split(",")].map((s) => s.trim()).filter(Boolean));

/** Skills as chips: Enter, a comma or Add turns the text into one. Used for a job and for a profile. */
export function SkillsField({
  id,
  label,
  inputLabel,
  skills,
  onSkills,
  text,
  onText,
}: {
  id: string;
  label: string;
  inputLabel: string;
  skills: string[];
  onSkills: (skills: string[]) => void;
  text: string;
  onText: (text: string) => void;
}) {
  const add = (typed = text) => {
    onSkills(withTyped(skills, typed));
    onText("");
  };
  return (
    <div>
      <label className="rap-pj-label" htmlFor={id}>
        {label}
      </label>
      <div className="rap-pj-skills">
        {skills.map((k) => (
          <button key={k} type="button" aria-label={`Remove ${k}`} onClick={() => onSkills(skills.filter((x) => x !== k))}>
            {k}
            <Ic n="x" s={14} />
          </button>
        ))}
        <input
          id={id}
          value={text}
          onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : onText(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={skills.length ? "Another skill" : "Figma, Python, German…"}
          aria-label={inputLabel}
        />
        {!!text.trim() && (
          <Btn type="button" v="soft" onClick={() => add()}>
            Add
          </Btn>
        )}
      </div>
    </div>
  );
}
