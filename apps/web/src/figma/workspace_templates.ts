/* Starter templates for Workspace documents. Each `content` is in the exact shape its editor
 * stores: documents are TipTap/ProseMirror JSON, spreadsheets are `{ cols, sheets: [...] }`
 * (sheet_book.ts), presentations are `{ slides: [{ title, body }] }`. Wording is profession-neutral:
 * members are not only software professionals (decision D-12). */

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
        { title: "Project kickoff", body: "Project name · Date" },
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
      slides: [
        { title: "Progress update", body: "Project · Period" },
        { title: "What we delivered", body: "" },
        { title: "Results", body: "" },
        { title: "Decisions we need from you", body: "" },
        { title: "Next period", body: "" },
      ],
    },
  },
];
