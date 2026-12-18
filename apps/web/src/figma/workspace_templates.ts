/* Starter templates for Workspace documents. Each `content` is in the exact shape its editor
 * stores: documents are TipTap/ProseMirror JSON, spreadsheets are `{ cols, sheets: [...] }`
 * (sheet_book.ts), presentations are `{ slides: [{ title, body }] }`. Wording is profession-neutral:
 * members are not only software professionals (decision D-12). */

import type { DocPreview } from "./files/model";

export type TemplateKind = "DOC" | "SHEET" | "SLIDES";
export type WorkspaceTemplate = {
  id: string;
  kind: TemplateKind;
  title: string;
  blurb: string;
  content: Record<string, unknown>;
};

const h = (level: 1 | 2, text: string) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const p = (text?: string) => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const bullets = (...items: string[]) => ({
  type: "bulletList",
  content: items.map((t) => ({ type: "listItem", content: [p(t)] })),
});
const doc = (...content: unknown[]) => ({ type: "doc", content });
const cell = (type: "tableHeader" | "tableCell", t: string) => ({ type, content: [p(t)] });
/** A table whose first row is the header. */
const table = (...rows: string[][]) => ({
  type: "table",
  content: rows.map((r, i) => ({
    type: "tableRow",
    content: r.map((t) => cell(i ? "tableCell" : "tableHeader", t)),
  })),
});

const HEAD = { b: true, color: "#ffffff", fill: "#107c41" };
const TOTAL = { b: true, fill: "#e2f0e8" };
const refs = (cols: string, from: number, to = from) =>
  Array.from({ length: to - from + 1 }, (_, i) => [...cols].map((c) => `${c}${from + i}`)).flat();
const look = (at: string[], f: Record<string, unknown>) => Object.fromEntries(at.map((r) => [r, f]));
/** Cells from rows of text, starting at A1 or the given row. */
const cellsOf = (rows: string[][], from = 1) =>
  Object.fromEntries(
    rows.flatMap((r, y) => r.map((v, x) => [`${"ABCDEFGHIJ"[x]}${from + y}`, v]).filter(([, v]) => v !== "")),
  );
const CASH = { nf: "currency", dp: 2 };

export const TEMPLATES: WorkspaceTemplate[] = [
  {
    id: "meeting-notes",
    kind: "DOC",
    title: "Meeting notes",
    blurb: "Agenda, decisions and action items",
    content: doc(
      h(1, "Meeting notes"),
      p("Date: · Attendees:"),
      h(2, "Agenda"),
      bullets("Topic 1", "Topic 2"),
      h(2, "Decisions"),
      bullets("Decision and who made it"),
      h(2, "Action items"),
      bullets("Action — owner — due date"),
    ),
  },
  {
    id: "project-brief",
    kind: "DOC",
    title: "Project brief",
    blurb: "Goal, scope, deliverables and timeline",
    content: doc(
      h(1, "Project brief"),
      h(2, "Goal"),
      p("What does success look like, and for whom?"),
      h(2, "Scope"),
      bullets("In scope", "Out of scope"),
      h(2, "Deliverables"),
      bullets("Deliverable — acceptance criteria"),
      h(2, "Timeline and milestones"),
      bullets("Milestone — date"),
      h(2, "Contacts"),
      p("Who decides, who delivers, who to ask."),
    ),
  },
  {
    id: "weekly-status",
    kind: "DOC",
    title: "Weekly status update",
    blurb: "Progress, next steps and blockers",
    content: doc(
      h(1, "Weekly status update"),
      h(2, "Done this week"),
      bullets(""),
      h(2, "Next week"),
      bullets(""),
      h(2, "Blockers and risks"),
      bullets(""),
    ),
  },
  {
    id: "project-budget",
    kind: "SHEET",
    title: "Project budget",
    blurb: "Items, quantities and totals that add up",
    content: {
      cols: 26,
      sheets: [
        {
          id: "budget",
          name: "Budget",
          rows: 100,
          freezeRow: true,
          cells: {
            A1: "Item",
            B1: "Quantity",
            C1: "Unit cost",
            D1: "Total",
            A2: "Item 1",
            B2: "1",
            C2: "0",
            D2: "=B2*C2",
            A3: "Item 2",
            B3: "1",
            C3: "0",
            D3: "=B3*C3",
            A4: "Item 3",
            B4: "1",
            C4: "0",
            D4: "=B4*C4",
            A6: "Total",
            D6: "=SUM(D2:D4)",
          },
          widths: { A: 220 },
          formats: {
            ...look(refs("ABCD", 1), HEAD),
            ...look(refs("CD", 2, 4), CASH),
            ...look(refs("ABC", 6), TOTAL),
            D6: { ...TOTAL, ...CASH },
          },
        },
      ],
    },
  },
  {
    id: "time-log",
    kind: "SHEET",
    title: "Time log",
    blurb: "Date, task and hours with a running total",
    content: {
      cols: 26,
      sheets: [
        {
          id: "log",
          name: "Time log",
          rows: 200,
          freezeRow: true,
          cells: { A1: "Date", B1: "Task", C1: "Hours", E1: "Total hours", F1: "=SUM(C2:C200)" },
          widths: { B: 300, E: 110 },
          formats: { ...look(refs("ABC", 1), HEAD), ...look(refs("EF", 1), TOTAL) },
        },
      ],
    },
  },
  {
    id: "project-kickoff",
    kind: "SLIDES",
    title: "Project kickoff",
    blurb: "Goals, team, plan and next steps",
    content: {
      slides: [
        { title: "Project kickoff", body: "Project name · Date", layout: "cover" },
        { title: "Goals", body: "What we will achieve and how we will know" },
        { title: "Team and roles", body: "Who does what" },
        { title: "Plan and milestones", body: "Key dates" },
        { title: "Next steps", body: "What happens this week" },
      ],
    },
  },
  {
    id: "client-update",
    kind: "SLIDES",
    title: "Client update",
    blurb: "Progress, results and decisions needed",
    content: {
      theme: "forest",
      slides: [
        { title: "Progress update", body: "Project · Period", layout: "cover" },
        { title: "What we delivered", body: "" },
        { title: "Results", body: "" },
        { title: "Decisions we need from you", body: "" },
        { title: "Next period", body: "" },
      ],
    },
  },
  {
    id: "proposal",
    kind: "DOC",
    title: "Client proposal",
    blurb: "Approach, price and timeline",
    content: doc(
      h(1, "Proposal"),
      p("Prepared for: client name · Prepared by: your name · Date"),
      h(2, "What you need"),
      p("Describe the client’s situation and the result they want, in their own words."),
      h(2, "How I will do it"),
      bullets("Step one and what it gives you", "Step two", "Step three"),
      h(2, "Price and timeline"),
      table(["Milestone", "Delivered by", "Price"], ["First draft", "Date", "0"], ["Final version", "Date", "0"]),
      h(2, "What is not included"),
      bullets("Work outside this proposal"),
      h(2, "Next step"),
      p("Tell me which milestone to start with and I will send the contract."),
    ),
  },
  {
    id: "cv",
    kind: "DOC",
    title: "CV",
    blurb: "Summary, experience and education",
    content: doc(
      h(1, "Your name"),
      p("Job title · City, country · email · phone"),
      h(2, "Summary"),
      p("Two or three sentences about what you do best and the work you want next."),
      h(2, "Experience"),
      p("Job title, company — start to end"),
      bullets("What you were responsible for", "A result you can show"),
      p("Job title, company — start to end"),
      bullets("What you were responsible for", "A result you can show"),
      h(2, "Education"),
      p("Degree or certificate, school — year"),
      h(2, "Skills and languages"),
      bullets("Skill", "Language and level"),
    ),
  },
  {
    id: "cover-letter",
    kind: "DOC",
    title: "Cover letter",
    blurb: "One page for a job application",
    content: doc(
      p("Your name"),
      p("City, date"),
      p(),
      p("Dear hiring manager,"),
      p("I am applying for the role of … at …. Say in one sentence why this role fits you."),
      p("Give one example of work you did that is close to this role, and what came out of it."),
      p("Say what you would like to do in the first months, and when you can start."),
      p("Kind regards,"),
      p("Your name"),
    ),
  },
  {
    id: "job-description",
    kind: "DOC",
    title: "Job description",
    blurb: "Role, requirements and how to apply",
    content: doc(
      h(1, "Job title"),
      p("Location or remote countries · Contract type · Pay range"),
      h(2, "About the role"),
      p("What this person will do and who they work with."),
      h(2, "Responsibilities"),
      bullets("Responsibility", "Responsibility"),
      h(2, "Requirements"),
      bullets("Must have", "Nice to have"),
      h(2, "How to apply"),
      p("What to send, the steps and how long they take."),
    ),
  },
  {
    id: "invoice",
    kind: "SHEET",
    title: "Invoice",
    blurb: "Lines, tax and the amount due",
    content: {
      cols: 26,
      sheets: [
        {
          id: "invoice",
          name: "Invoice",
          rows: 100,
          noGrid: true,
          cells: {
            ...cellsOf([
              ["Invoice"],
              ["From", "Your name and address"],
              ["To", "Client name and address"],
              ["Number", "001"],
              ["Date", ""],
              [],
              ["Description", "Quantity", "Price", "Amount"],
              ["Work done", "1", "0", "=B8*C8"],
              ["Work done", "1", "0", "=B9*C9"],
              ["Work done", "1", "0", "=B10*C10"],
              [],
              ["", "", "Subtotal", "=SUM(D8:D10)"],
              ["Tax rate (%)", "0", "Tax", "=D12*B13/100"],
              ["", "", "Amount due", "=D12+D13"],
            ]),
          },
          widths: { A: 240, B: 190, C: 120, D: 120 },
          formats: {
            A1: { b: true, size: 24, color: "#107c41" },
            ...look(refs("A", 2, 5), { b: true }),
            ...look(refs("ABCD", 7), HEAD),
            ...look(refs("CD", 8, 10), CASH),
            ...look(refs("D", 12, 13), CASH),
            C14: TOTAL,
            D14: { ...TOTAL, ...CASH },
          },
        },
      ],
    },
  },
  {
    id: "monthly-budget",
    kind: "SHEET",
    title: "Monthly budget",
    blurb: "Income, costs and what is left",
    content: {
      cols: 26,
      sheets: [
        {
          id: "month",
          name: "Budget",
          rows: 100,
          freezeRow: true,
          cells: cellsOf([
            ["Item", "Planned", "Actual", "Difference"],
            ["Income", "0", "0", "=C2-B2"],
            ["Rent", "0", "0", "=B3-C3"],
            ["Food", "0", "0", "=B4-C4"],
            ["Travel", "0", "0", "=B5-C5"],
            ["Software", "0", "0", "=B6-C6"],
            ["Other", "0", "0", "=B7-C7"],
            ["Total costs", "=SUM(B3:B7)", "=SUM(C3:C7)", "=B8-C8"],
            ["Left over", "=B2-B8", "=C2-C8"],
          ]),
          widths: { A: 180 },
          formats: {
            ...look(refs("ABCD", 1), HEAD),
            ...look(refs("BCD", 2, 7), CASH),
            ...look(refs("BCD", 8, 9), { ...TOTAL, ...CASH }),
            ...look(refs("A", 8, 9), TOTAL),
          },
        },
      ],
    },
  },
  {
    id: "project-tracker",
    kind: "SHEET",
    title: "Project tracker",
    blurb: "Tasks, owners, dates and hours",
    content: {
      cols: 26,
      sheets: [
        {
          id: "tasks",
          name: "Tasks",
          rows: 200,
          freezeRow: true,
          cells: {
            ...cellsOf([
              ["Task", "Owner", "Start", "Due", "Status", "Hours"],
              ["First task", "", "", "", "To do", "0"],
              ["Second task", "", "", "", "To do", "0"],
              ["Third task", "", "", "", "To do", "0"],
            ]),
            H1: "Hours planned",
            I1: "=SUM(F2:F200)",
          },
          widths: { A: 260, B: 140, H: 130 },
          formats: { ...look(refs("ABCDEF", 1), HEAD), ...look(refs("HI", 1), TOTAL) },
        },
      ],
    },
  },
  {
    id: "pitch",
    kind: "SLIDES",
    title: "Pitch",
    blurb: "Problem, answer, plan and request",
    content: {
      theme: "violet",
      slides: [
        { title: "Your product name", body: "One sentence that says what it does", layout: "cover" },
        { title: "The problem", body: "Who has it\nHow they solve it today\nWhat that costs them" },
        { title: "Our answer", body: "What it does\nWhy it is better", layout: "bullets" },
        {
          title: "How it works",
          body: "Before\nStep one\nStep two",
          body2: "After\nResult one\nResult two",
          layout: "two",
        },
        { title: "The plan", body: "Now\nNext three months\nNext year" },
        { title: "What we ask for", body: "Thank you for your time", layout: "section" },
      ],
    },
  },
  {
    id: "portfolio",
    kind: "SLIDES",
    title: "Portfolio",
    blurb: "Show your best work",
    content: {
      theme: "night",
      slides: [
        { title: "Your name", body: "What you do", layout: "cover" },
        { title: "About me", body: "Your background\nThe work you like most" },
        { title: "Project one", body: "The task\nWhat you did", body2: "The result", layout: "two" },
        { title: "Project two", body: "The task\nWhat you did", body2: "The result", layout: "two" },
        { title: "Contact", body: "Email · Website", layout: "section" },
      ],
    },
  },
  {
    id: "training",
    kind: "SLIDES",
    title: "Training session",
    blurb: "Teach a topic step by step",
    content: {
      theme: "sunset",
      slides: [
        { title: "Training topic", body: "Trainer · Date", layout: "cover" },
        { title: "What you will learn", body: "Goal one\nGoal two\nGoal three" },
        { title: "Part one", body: "", layout: "section" },
        { title: "Key ideas", body: "Idea\nExample" },
        { title: "Try it yourself", body: "The exercise\nHow much time you have" },
        { title: "Questions", body: "Where to find help afterwards", layout: "section" },
      ],
    },
  },
];

/** The same short preview the API makes, for templates that are not saved yet. */
export function previewOf(t: WorkspaceTemplate): DocPreview {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = t.content as any;
  if (t.kind === "SHEET") {
    const cells = c.sheets[0].cells;
    return {
      rows: Array.from({ length: 9 }, (_, r) =>
        ["A", "B", "C", "D", "E"].map((l) => {
          const v = cells[`${l}${r + 1}`] ?? "";
          return v.startsWith("=") ? "" : v;
        }),
      ),
    };
  }
  const textOf = (n: any): string => n.text ?? (n.content ?? []).map(textOf).join(n.type === "tableRow" ? " | " : " ");
  const lines: { text: string; heading: boolean }[] = [];
  const walk = (n: any) => {
    if (n.type === "heading" || n.type === "paragraph" || n.type === "tableRow")
      lines.push({ text: textOf(n) || " ", heading: n.type === "heading" });
    else (n.content ?? []).forEach(walk);
  };
  walk(c);
  return { lines: lines.slice(0, 22) };
}
