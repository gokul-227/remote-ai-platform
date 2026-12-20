const stop = new Set(
  "the and that this for are you your our with will work job team from who all have has but can they their about looking join experience skills role years remote more other into must able using such including company what how would".split(
    " ",
  ),
);
const words = (s: string) => s.toLowerCase().match(/[\p{L}][\p{L}\d+#]*(?:[.-][\p{L}\d]+)*/gu) ?? [];
export function keywords(text: string) {
  const counts = new Map<string, number>();
  for (const term of words(text)) {
    if (term.length < 2 || term.length > 40 || stop.has(term)) continue;
    counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12);
}

export function review(text: string, job: string) {
  const tokens = words(text);
  const seen = new Set(tokens);
  const terms = keywords(job);
  const missing = terms.filter(([term]) => !seen.has(term));
  const headings = text.split(/[\r\n]+/).map((line) => line.split(":", 1)[0].trim().toLowerCase());
  const sections = [
    ["experience", "work experience", "professional experience", "employment history", "work history"],
    ["skills", "technical skills", "key skills", "core competencies"],
    ["education", "education and training", "qualifications"],
  ]
    .filter((aliases) => !aliases.some((title) => headings.includes(title)))
    .map(([title]) => title);
  const parts = text.split(/[.!?\n]+/).filter((s) => s.trim());
  const checks: { label: string; fix: string; points: number; max: number }[] = [];
  const add = (label: string, fix: string, ratio: number, max = 15) =>
    checks.push({ label, fix, points: Math.round(max * ratio), max });
  add("Sections", "Add clear headings for " + sections.join(", ") + ".", 1 - sections.length / 3);
  add(
    "Contact",
    "Include a professional email address.",
    Number(/[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){0,6}\.[a-z]{2,63}\b/i.test(text)),
  );
  add(
    "Length · " + tokens.length + " words",
    tokens.length < 200
      ? "Add detail about recent responsibilities and outcomes. Aim for 200–900 words."
      : "Trim older or repetitive points to get below 900 words.",
    Number(tokens.length >= 200 && tokens.length <= 900),
  );
  add(
    "Action verbs",
    "Use specific verbs like led, built or improved to describe two contributions.",
    Math.min(
      1,
      (text.match(
        /\b(led|built|created|designed|developed|grew|improved|reduced|launched|delivered|managed|increased|automated|implemented|shipped|coached|saved|wrote|owned|mentored)\b/gi,
      )?.length ?? 0) / 2,
    ),
  );
  add(
    "Quantified results",
    "Show a measurable outcome such as time saved, revenue or percentage growth.",
    Number(
      /(?:[$€£]\s?\d|\d\s?(?:%|hours|days|users|clients|customers|projects|sales|minutes|seconds|x\b))/i.test(text),
    ),
  );
  add(
    "Readability",
    "Split long sentences into short bullets. Aim for an average of 24 words or fewer.",
    Number(tokens.length > 0 && tokens.length <= 24 * parts.length),
    10,
  );
  const total = terms.length;
  if (total)
    add(
      "Keyword match · " + (total - missing.length) + "/" + total,
      "If accurate, include " + missing.map(([term]) => term).join(", ") + ".",
      1 - missing.length / total,
    );
  return {
    checks,
    score: Math.round((100 * checks.reduce((n, c) => n + c.points, 0)) / checks.reduce((n, c) => n + c.max, 0)),
  };
}
