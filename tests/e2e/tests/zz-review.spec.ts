import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { test, type Browser, type Page } from "@playwright/test";
import { apiAs, signUp, unique } from "./support";

// Design review helper (not part of CI). REVIEW_OUT=<dir> seeds a small believable community once,
// then captures every screen. REVIEW_ROUTES, REVIEW_SIZES and REVIEW_THEMES narrow the run.
const OUT = process.env.REVIEW_OUT;
const STATE = `${OUT}/state.json`;
const ROUTES = (
  process.env.REVIEW_ROUTES ||
  "home,feed,notifications,assistant,profile,network,invitations,suggestions,engineers,companies,coprofile,messenger,channels,groups,events,meetings,calls,jobs,recs,saved,applications,onboarding,dash,postjob,cojobs,candidates,codash,ride,talent,work,freelancework,taskmarket,contracts,submissions,worklog,earnings,copayments,reviews,workspace,projects,backlog,timeline,docs,sheets,slides,files,repos,quality,browser,settings,billing,security,notifysettings,privacydata,apps,help,support,search"
).split(",");
const SIZES = (process.env.REVIEW_SIZES || "1440x900,390x844").split(",").map((s) => s.split("x").map(Number));
const THEMES = (process.env.REVIEW_THEMES || "light").split(",");

async function member(browser: Browser, name: string, headline: string, skills: string[]) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signUp(page, { as: "professional", name, email: unique("review") });
  await apiAs(page.request, page, "post", "/engineers/me", {
    headline,
    skills,
    location: "Nairobi, Kenya",
    summary: `${headline}. I enjoy clear writing, small teams and finishing what I start.`,
    is_public: true,
    is_open_to_work: true,
  });
  const me = await (await apiAs(page.request, page, "get", "/auth/me")).json();
  return { page, id: me.id as string };
}
async function call(page: Page, method: "get" | "post" | "patch" | "put", path: string, data?: unknown) {
  const r = await apiAs(page.request, page, method, path, data);
  if (!r.ok()) console.log("seed", method, path, r.status(), (await r.text()).slice(0, 160));
  return r.ok() ? r.json().catch(() => null) : null;
}

test("seed", async ({ browser }) => {
  test.skip(!OUT || existsSync(STATE), "Set REVIEW_OUT; seeding runs once per folder");
  test.setTimeout(300_000);
  mkdirSync(OUT!, { recursive: true });
  const amina = await member(browser, "Amina Otieno", "Frontend developer", ["React", "TypeScript", "CSS"]);
  const brian = await member(browser, "Brian Mwangi", "Data analyst", ["SQL", "Python", "Tableau"]);
  const chloe = await member(browser, "Chloe Martin", "Product designer", ["Figma", "Research", "Prototyping"]);
  for (const other of [brian, chloe]) {
    const c = await call(other.page, "post", "/connections", { receiver_id: amina.id });
    if (c && other === brian) await call(amina.page, "patch", `/connections/${c.id}`, { status: "ACCEPTED" });
  }
  const posts: string[] = [];
  for (const [who, content] of [
    [brian, "I published a small guide on cleaning messy spreadsheets with Python. Happy to answer questions here."],
    [chloe, "Looking for two people to test a booking flow this week. It takes 15 minutes on your phone."],
    [amina, "Three months into working remotely. The habit that helped most: writing down the next step before I stop for the day."],
  ] as const) {
    const p = await call(who.page, "post", "/social/posts", { content, visibility: "PUBLIC" });
    if (p) posts.push(p.id);
  }
  for (const id of posts) {
    await call(amina.page, "post", `/social/posts/${id}/comments`, { content: "Thanks for sharing this." });
    await call(brian.page, "put", `/social/posts/${id}/reaction`, { reaction: "LIKE" });
  }
  await call(amina.page, "post", "/groups", { name: "Nairobi Remote Workers", description: "Meet others working remotely from Nairobi." });
  await call(chloe.page, "post", "/groups", { name: "Design critique", description: "Share work in progress and get useful feedback." });
  await call(chloe.page, "post", "/events", { title: "Portfolio review evening", starts_at: new Date(Date.now() + 5 * 864e5).toISOString(), location: "Online", description: "Bring one project." });
  const conv = await call(brian.page, "post", "/conversations", { recipient_id: amina.id, participant_id: amina.id, user_id: amina.id });
  if (conv) for (const content of ["Hi Amina, did you see the analyst role?", "It is open to people in Kenya."]) await call(brian.page, "post", `/conversations/${conv.id}/messages`, { content });
  await call(amina.page, "post", "/companies/me", { name: "Savanna Studio", description: "A small product studio.", industry: "Software", location: "Nairobi" });
  for (const title of ["Junior React developer", "Support specialist", "Data analyst"])
    await call(amina.page, "post", "/jobs", { title, description: "You will work with a small remote team, own a clear area and get regular feedback. Requirements: clear English, reliable internet and curiosity.", workplace_type: "remote" });
  const project = await call(amina.page, "post", "/projects", { title: "Booking app relaunch", description: "Rebuild the booking flow and launch it in March." });
  if (project) for (const title of ["Map the current flow", "Draft new screens", "Build the calendar", "Test with five people"]) await call(amina.page, "post", "/projects/tasks", { project_id: project.id, title });
  await call(amina.page, "post", "/documents", { kind: "DOC", title: "Launch notes" });
  await amina.page.context().storageState({ path: STATE });
  writeFileSync(`${OUT}/ids.json`, JSON.stringify({ amina: amina.id, brian: brian.id, project: project?.id }));
});

test("capture", async ({ browser }) => {
  test.skip(!OUT, "Set REVIEW_OUT to capture screens");
  test.setTimeout(1_800_000);
  const found: string[] = [];
  for (const [width, height] of SIZES) {
    const context = await browser.newContext({ storageState: STATE, viewport: { width, height } });
    const page = await context.newPage();
    let errors: string[] = [];
    page.on("pageerror", (e) => errors.push("PAGE " + e.message.slice(0, 120)));
    page.on("response", (r) => {
      if (r.status() >= 400 && r.url().includes("/api/")) errors.push(`${r.status()} ${r.url().replace(/^.*\/api\/v1/, "").slice(0, 80)}`);
    });
    for (const route of ROUTES) {
      errors = [];
      await page.goto(`/#${route}`);
      await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(500);
      for (const theme of THEMES) {
        await page.evaluate((t) => {
          localStorage.setItem("rap-theme", t);
          document.documentElement.dataset.theme = t;
        }, theme);
        await page.screenshot({ path: `${OUT}/${route.replace("/", "_")}-${width}-${theme}.png` });
      }
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) errors.push(`overflow ${over}`);
      if (errors.length) found.push(`${width} ${route}: ${[...new Set(errors)].join(" | ")}`);
    }
    await context.close();
  }
  console.log(found.join("\n") || "no errors");
});
