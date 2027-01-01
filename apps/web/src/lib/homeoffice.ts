import { internalPublicReadHeaders } from "./internalPublicRead";
import { cappedHeader } from "./landing";
import { API_URL, type PublicJob } from "./site";

/**
 * German home-office pages (/homeoffice-jobs and /homeoffice-jobs/<thema>). They list only remote jobs
 * from the live catalogue; a page with fewer than HOMEOFFICE_MIN jobs is noindex and not in the sitemap.
 * The advice is written by hand: figures (Minijob limit) must be checked every January.
 */
export const HOMEOFFICE_MIN = 5;
export const HOMEOFFICE_PAGE_SIZE = 30;
export const HOMEOFFICE_PATH = "/homeoffice-jobs";

export type Thema = {
  slug: string;
  /** Link text. */
  name: string;
  /** Page heading; also starts the title. */
  heading: string;
  /** API filters, on top of is_remote=true. Repeated keys mean "any of". */
  filter: [string, string][];
  intro: string;
  tips: string[];
  faq?: { q: string; a: string }[];
};

export const HUB: Thema = {
  slug: "",
  name: "Alle Homeoffice-Jobs",
  heading: "Homeoffice-Jobs",
  filter: [["language", "de"]],
  intro:
    "Stellenanzeigen auf Deutsch, bei denen der Arbeitgeber Arbeit von zu Hause angibt. Jede Anzeige führt zum Arbeitgeber oder zur ursprünglichen Jobbörse.",
  tips: [
    "Lies nach, ob die Stelle ganz im Homeoffice ist oder nur an einzelnen Tagen. Manche Arbeitgeber verlangen Treffen vor Ort.",
    "Prüfe, in welchen Ländern du wohnen darfst. Viele Stellen sind auf Deutschland, Österreich oder die Schweiz begrenzt.",
    "Kläre vor der Zusage, wer Laptop, Headset und Internet bezahlt.",
    "Bezahle nie Geld für eine Stelle, ein Starterpaket oder eine Schulung. Seriöse Arbeitgeber verlangen das nicht.",
  ],
  faq: [
    {
      q: "Woran erkenne ich unseriöse Homeoffice-Angebote?",
      a: "Warnzeichen sind Vorkasse, ein sehr hoher Verdienst ohne Anforderungen, kein Firmenname, ein Kontakt nur über Messenger und die Bitte, Geld oder Pakete weiterzuleiten. Melde solche Anzeigen und bewirb dich nicht.",
    },
    {
      q: "Brauche ich ein eigenes Arbeitszimmer?",
      a: "Meist reicht ein ruhiger Platz mit stabilem Internet. Bei Arbeit mit Kundendaten kann der Arbeitgeber verlangen, dass niemand mithören oder den Bildschirm sehen kann.",
    },
  ],
};

export const THEMEN: Thema[] = [
  {
    slug: "teilzeit",
    name: "Teilzeit",
    heading: "Homeoffice-Jobs in Teilzeit",
    filter: [["query", "teilzeit"]],
    intro: "Teilzeitstellen, die du von zu Hause aus erledigen kannst, vom Kundenservice bis zum Marketing.",
    tips: [
      "Frage nach festen Zeiten. Teilzeit heißt nicht immer, dass du die Stunden frei einteilen kannst.",
      "Rechne das Gehalt auf deine Stunden um, wenn die Anzeige nur ein Vollzeitgehalt nennt.",
      "Auch mit weniger Tagen pro Woche hast du Anspruch auf Urlaub. Er wird nach Arbeitstagen berechnet.",
    ],
    faq: [
      {
        q: "Wie viele Stunden sind Teilzeit?",
        a: "Teilzeit ist jede Stelle mit weniger Wochenstunden als eine vergleichbare Vollzeitstelle im selben Betrieb. In Anzeigen sind oft 15 bis 30 Stunden gemeint.",
      },
    ],
  },
  {
    slug: "minijob",
    name: "Minijob",
    heading: "Minijobs im Homeoffice",
    filter: [["query", "minijob"]],
    intro: "Minijobs, die der Arbeitgeber für die Arbeit von zu Hause ausschreibt.",
    tips: [
      "2027 liegt die Verdienstgrenze in Deutschland bei 633 Euro im Monat. Beim Mindestlohn von 14,60 Euro sind das rund 43 Stunden.",
      "Auch im Minijob hast du Anspruch auf bezahlten Urlaub und auf Lohn bei Krankheit.",
      "Mehrere Minijobs werden zusammengerechnet. Sag dem Arbeitgeber, wenn du schon einen hast.",
    ],
    faq: [
      {
        q: "Wie viel darf ich 2027 im Minijob verdienen?",
        a: "Bis zu 633 Euro im Monat im Durchschnitt, also 7.596 Euro im Jahr. Die Grenze gilt in Deutschland seit dem 1. Januar 2027.",
      },
    ],
  },
  {
    slug: "call-center",
    name: "Callcenter und Kundenservice",
    heading: "Callcenter-Jobs im Homeoffice",
    filter: [
      ["language", "de"],
      ["title", "kundenservice"],
      ["title", "kundenberater"],
      ["title", "kundenbetreuer"],
      ["title", "call center"],
      ["title", "callcenter"],
      ["title", "customer support"],
      ["title", "customer service"],
    ],
    intro: "Kundenservice per Telefon, Chat oder E-Mail, den du von zu Hause aus machst.",
    tips: [
      "Achte darauf, ob du Anrufe annimmst (Inbound) oder Kunden anrufst (Outbound). Outbound ist meist Verkauf.",
      "Frage nach dem festen Grundlohn. Provision sollte dazukommen und ihn nicht ersetzen.",
      "Kläre, ob die Einarbeitung auch online stattfindet und ob sie bezahlt wird.",
    ],
  },
  {
    slug: "quereinsteiger",
    name: "Quereinsteiger",
    heading: "Homeoffice-Jobs für Quereinsteiger",
    filter: [["query", "quereinsteiger"]],
    intro: "Stellen im Homeoffice, in denen Quereinsteiger ausdrücklich erwähnt werden.",
    tips: [
      "Nenne in der Bewerbung Beispiele aus deinem alten Beruf, die zur neuen Aufgabe passen.",
      "Frage, wie lange die Einarbeitung dauert und wer dein Ansprechpartner ist.",
      "Vorsicht bei Angeboten, für die du zuerst einen Kurs kaufen sollst.",
    ],
  },
  {
    slug: "vertrieb",
    name: "Vertrieb",
    heading: "Vertriebsjobs im Homeoffice",
    filter: [
      ["language", "de"],
      ["query", "vertrieb"],
    ],
    intro: "Vertrieb von zu Hause: Telefonvertrieb, Terminvereinbarung, Beratung und Kundenbetreuung.",
    tips: [
      "Prüfe, ob du angestellt oder selbstständig arbeitest. Selbstständige zahlen Versicherung und Steuern selbst.",
      "Lass dir zeigen, wie viel das Team im Schnitt verdient, nicht nur den höchsten möglichen Verdienst.",
      "Frage, ob Außentermine dazugehören und wer die Reisekosten trägt.",
    ],
  },
  {
    slug: "marketing",
    name: "Marketing",
    heading: "Marketing-Jobs im Homeoffice",
    filter: [
      ["language", "de"],
      ["query", "marketing"],
    ],
    intro: "Online-Marketing, Social Media, Inhalte und Kampagnen mit Arbeit von zu Hause.",
    tips: [
      "Zeige zwei oder drei eigene Arbeiten mit Ergebnis statt einer langen Liste von Programmen.",
      "Frage, welche Kanäle du betreust und wer über das Budget entscheidet.",
    ],
  },
  {
    slug: "buero",
    name: "Büro und Sachbearbeitung",
    heading: "Büro-Jobs im Homeoffice",
    filter: [
      ["language", "de"],
      ["title", "sachbearbeit"],
      ["title", "assistenz"],
      ["title", "assistent"],
      ["title", "backoffice"],
      ["title", "bürokauf"],
      ["title", "büromanagement"],
      ["title", "datenerfass"],
    ],
    intro: "Sachbearbeitung, Assistenz, Backoffice und Datenerfassung von zu Hause.",
    tips: [
      "Reine Datenerfassung im Homeoffice ist selten und wird oft für Betrug genutzt. Prüfe die Firma vor der Bewerbung.",
      "Gute Kenntnisse in Tabellen und Textprogrammen werden fast immer erwartet. Nenne konkrete Aufgaben, die du damit erledigt hast.",
    ],
  },
  {
    slug: "buchhaltung",
    name: "Buchhaltung und Steuern",
    heading: "Buchhaltung und Steuern im Homeoffice",
    filter: [
      ["language", "de"],
      ["title", "buchhalt"],
      ["title", "steuerfach"],
      ["title", "steuerberat"],
      ["title", "lohn"],
      ["title", "accountant"],
    ],
    intro: "Stellen für Buchhaltung, Lohnabrechnung und Steuerfachangestellte mit Homeoffice.",
    tips: [
      "Nenne die Programme, mit denen du arbeitest. Arbeitgeber suchen gezielt danach.",
      "Frage, wie Belege zu dir kommen und ob für den Monatsabschluss Tage im Büro nötig sind.",
    ],
  },
  {
    slug: "it",
    name: "IT und Softwareentwicklung",
    heading: "IT-Jobs im Homeoffice",
    filter: [
      ["language", "de"],
      ["title", "entwickler"],
      ["title", "developer"],
      ["title", "engineer"],
      ["title", "administrator"],
      ["title", "it-"],
    ],
    intro: "Softwareentwicklung, Systemadministration und IT-Support mit deutscher Stellenanzeige.",
    tips: [
      "Prüfe, ob Rufbereitschaft dazugehört und wie sie bezahlt wird.",
      "Ein kleines öffentliches Projekt sagt mehr als eine lange Liste von Technologien.",
    ],
  },
  {
    slug: "werkstudent",
    name: "Werkstudenten",
    heading: "Werkstudentenjobs im Homeoffice",
    filter: [["query", "werkstudent"]],
    intro: "Werkstudentenstellen, bei denen du ganz oder teilweise von zu Hause arbeitest.",
    tips: [
      "Während der Vorlesungszeit sind in der Regel höchstens 20 Stunden pro Woche möglich, damit du als Werkstudent giltst.",
      "Lege deiner Bewerbung eine aktuelle Immatrikulationsbescheinigung bei.",
    ],
  },
];

export const themaBySlug = (slug: string) => THEMEN.find((t) => t.slug === slug) ?? null;
export const themaPath = (t: Thema) => (t.slug ? `${HOMEOFFICE_PATH}/${t.slug}` : HOMEOFFICE_PATH);

export function themaQuery(t: Thema, page = 1, limit = HOMEOFFICE_PAGE_SIZE): string {
  const p = new URLSearchParams(t.filter);
  p.set("is_remote", "true");
  p.set("limit", String(limit));
  if (page > 1) p.set("skip", String((page - 1) * limit));
  return p.toString();
}

export type ThemaJobs = { jobs: PublicJob[]; total: number; capped: boolean; unavailable?: true };

export async function fetchThema(t: Thema, page = 1, limit = HOMEOFFICE_PAGE_SIZE): Promise<ThemaJobs> {
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs?${themaQuery(t, page, limit)}`, {
      headers: internalPublicReadHeaders(),
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { jobs: [], total: 0, capped: false, unavailable: true };
    const jobs: PublicJob[] = await res.json();
    return {
      jobs: jobs.filter((j) => !j.expired_at),
      total: Number(res.headers.get("x-total-count")) || jobs.length,
      capped: cappedHeader(res),
    };
  } catch {
    return { jobs: [], total: 0, capped: false, unavailable: true };
  }
}

/** German pages with enough live jobs to offer to search engines; the hub first. */
export async function liveThemen(): Promise<{ thema: Thema; total: number; capped: boolean }[]> {
  const all = await Promise.all(
    [HUB, ...THEMEN].map(async (thema) => {
      const { total, capped } = await fetchThema(thema, 1, 1);
      return { thema, total, capped };
    }),
  );
  return all.filter((t) => t.total >= HOMEOFFICE_MIN);
}

export const zahl = (n: number, capped = false) => `${capped ? "über " : ""}${n.toLocaleString("de-DE")}`;
