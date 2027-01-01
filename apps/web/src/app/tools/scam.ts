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
  /** The question, answered yes when the warning sign is present. */
  question: string;
  why: string;
  sources: SourceKey[];
  /** Words in a pasted ad that suggest this sign (lower case). */
  words?: RegExp;
};

export const FLAGS: Flag[] = [
  {
    id: "fee",
    question: "Do they ask you to pay for anything: training, a starter kit, a certificate, equipment or a fee to get the job?",
    why: "Real employers do not charge you to be hired. Paying up front is the most common sign of a job scam.",
    sources: ["ftc", "cafc"],
    words: /\b(starter kit|registration fee|training fee|upfront|up-front|deposit|unlock|upgrade fee|pay for (your )?(training|equipment|certification))\b/,
  },
  {
    id: "cheque",
    question: "Do they send you a cheque or money and ask you to send part of it back, buy gift cards, or pass money on?",
    why: "This is a fake-cheque or money-mule scheme. The cheque bounces later and you lose the money, or you end up moving stolen funds.",
    sources: ["ftc", "cafc"],
    words: /\b(gift cards?|send (the )?(rest|remaining|difference) back|deposit (the|a) (check|cheque)|wire (the )?funds|receive (and|&) (forward|transfer) (money|payments))\b/,
  },
  {
    id: "reship",
    question: "Is the job to receive parcels at home and send them on somewhere else?",
    why: "“Reshipping” jobs often move goods bought with stolen cards, and the pay never arrives.",
    sources: ["ftc"],
    words: /\b(reship|re-ship|repackage|forward (the )?(packages|parcels))\b/,
  },
  {
    id: "easy-money",
    question: "Does it promise a lot of money for very little time or effort?",
    why: "High pay for minimal work is a classic lure in scam job offers.",
    sources: ["ftc", "cafc"],
    words: /\b(easy money|no experience (needed|required).{0,40}\$|earn \$?\d[\d,]* (a|per) (day|week)|from home.{0,30}(thousands|\$\d{4,}))/,
  },
  {
    id: "tasks",
    question: "Are you asked to join an app or platform and do simple tasks (liking, rating, reviewing, ‘optimising’ products) for pay?",
    why: "Task scams show earnings on a balance you cannot withdraw until you pay a ‘deposit’.",
    sources: ["cafc"],
    words: /\b(simple tasks|rate products|like videos|optimi[sz]e (products|orders)|commission per task|task platform)\b/,
  },
  {
    id: "unsolicited",
    question: "Did the offer come to you out of the blue, for a job you never applied for?",
    why: "An unexpected offer, often by text or chat app, is a common first contact in job scams.",
    sources: ["cafc"],
  },
  {
    id: "email",
    question: "Does the recruiter write from a free web-mail address (like Gmail or Outlook) instead of the company’s own domain?",
    why: "Real companies usually hire from their own domain. Check the address against the company’s website.",
    sources: ["cafc"],
    words: /@(gmail|outlook|hotmail|yahoo|proton|protonmail|aol|icloud)\.(com|me)\b/,
  },
  {
    id: "recruit",
    question: "Is a big part of the job recruiting other people?",
    why: "Pay that comes from bringing in others can be a pyramid scheme.",
    sources: ["cafc"],
    words: /\b(recruit (your )?(friends|others|people)|build (your|a) team.{0,30}commission|downline)\b/,
  },
  {
    id: "placement-fee",
    question: "Does an agency or ‘placement firm’ charge you a fee, or promise a job only after you pay?",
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
