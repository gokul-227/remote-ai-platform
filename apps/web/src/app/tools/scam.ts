/**
 * "Is this remote job real?" checklist. Each warning sign is paraphrased from official
 * consumer-protection advice and links to it. Runs in the browser; nothing is sent.
 */
export const SOURCES = {
  ftc: {
    name: "U.S. Federal Trade Commission: Job Scams",
    url: "https://consumer.ftc.gov/articles/job-scams",
  },
  cafc: {
    name: "Canadian Anti-Fraud Centre: Job scams",
    url: "https://antifraudcentre-centreantifraude.ca/scams-fraudes/job-emploi-eng.htm",
  },
} as const;
export type SourceKey = keyof typeof SOURCES;

export type Flag = {
  id: string;
  /** What the person would notice, in a few words. */
  label: string;
  hint: string;
  why: string;
  sources: SourceKey[];
  /** Words in a pasted ad that suggest this sign (lower case). */
  words?: RegExp;
};

export const FLAGS: Flag[] = [
  {
    id: "fee",
    label: "You have to pay something",
    hint: "Training, a starter kit, a certificate, equipment or a fee",
    why: "Real employers do not charge you to be hired. Paying up front is the most common sign of a job scam.",
    sources: ["ftc", "cafc"],
    words: /\b(starter kit|registration fee|training fee|upfront|up-front|deposit|unlock|upgrade fee|pay for (your )?(training|equipment|certification))\b/,
  },
  {
    id: "cheque",
    label: "They send money to pass on",
    hint: "A cheque, a transfer or gift cards",
    why: "This is a fake-cheque or money-mule scheme. The cheque bounces later and you lose the money, or you end up moving stolen funds.",
    sources: ["ftc", "cafc"],
    words: /\b(gift cards?|send (the )?(rest|remaining|difference) back|deposit (the|a) (check|cheque)|wire (the )?funds|receive (and|&) (forward|transfer) (money|payments))\b/,
  },
  {
    id: "reship",
    label: "You receive and forward parcels",
    hint: "At your own home",
    why: "“Reshipping” jobs often move goods bought with stolen cards, and the pay never arrives.",
    sources: ["ftc"],
    words: /\b(reship|re-ship|repackage|forward (the )?(packages|parcels))\b/,
  },
  {
    id: "easy-money",
    label: "A lot of money for little work",
    hint: "",
    why: "High pay for minimal work is a classic lure in scam job offers.",
    sources: ["ftc", "cafc"],
    words: /\b(easy money|no experience (needed|required).{0,40}\$|earn \$?\d[\d,]* (a|per) (day|week)|from home.{0,30}(thousands|\$\d{4,}))/,
  },
  {
    id: "tasks",
    label: "Paid for likes, ratings or “tasks”",
    hint: "In an app or on a platform",
    why: "Task scams show earnings on a balance you cannot withdraw until you pay a ‘deposit’.",
    sources: ["cafc"],
    words: /\b(simple tasks|rate products|like videos|optimi[sz]e (products|orders)|commission per task|task platform)\b/,
  },
  {
    id: "unsolicited",
    label: "The offer came out of the blue",
    hint: "You never applied",
    why: "An unexpected offer, often by text or chat app, is a common first contact in job scams.",
    sources: ["cafc"],
  },
  {
    id: "email",
    label: "They write from a free email address",
    hint: "Gmail or Outlook, not the company’s own",
    why: "Real companies usually hire from their own domain. Check the address against the company’s website.",
    sources: ["cafc"],
    words: /@(gmail|outlook|hotmail|yahoo|proton|protonmail|aol|icloud)\.(com|me)\b/,
  },
  {
    id: "recruit",
    label: "You must recruit other people",
    hint: "",
    why: "Pay that comes from bringing in others can be a pyramid scheme.",
    sources: ["cafc"],
    words: /\b(recruit (your )?(friends|others|people)|build (your|a) team.{0,30}commission|downline)\b/,
  },
  {
    id: "placement-fee",
    label: "An agency wants money for a job",
    hint: "Before or after the promise",
    why: "Charging job seekers up front is a warning sign; fees for ‘guaranteed’ jobs or job lists are common scams.",
    sources: ["ftc"],
    words: /\b(job guarantee|guaranteed (job|placement)|placement fee)\b/,
  },
];

/** Warning signs whose wording appears in a pasted ad: hints only, the person decides. */
export function hintsFromText(text: string): string[] {
  const t = text.toLowerCase();
  if (t.trim().length < 20) return [];
  return FLAGS.filter((f) => f.words?.test(t)).map((f) => f.id);
}

export type Verdict = { level: "none" | "some" | "many"; text: string };
export function verdict(yes: number): Verdict {
  if (yes === 0)
    return {
      level: "none",
      text: "None of these warning signs so far. Keep checking: look the employer up on its own website and never pay to get a job.",
    };
  if (yes === 1)
    return {
      level: "some",
      text: "One warning sign. Stop and check before you share documents or money: contact the company through its own website.",
    };
  return {
    level: "many",
    text: `${yes} warning signs. This looks like a scam. Do not pay, do not send documents, and report it to the job board and your national fraud centre.`,
  };
}
