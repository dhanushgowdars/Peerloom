// Home, progress, resources and notifications, through the real server.
import { execFileSync } from "node:child_process";
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import {
  expect,
  inDays,
  newBrowser,
  noSidewaysScrolling,
  PASSWORD,
  type Person,
  test,
} from "./people";

type Skills = { items: { id: string; name: string }[] };

/** Someone with an account and a browser, made without the pages of other screens. */
class Member {
  token = "";
  space = "";
  id = "";
  constructor(readonly person: Person) {}
  get page() {
    return this.person.page;
  }
  async call<T = { id: string }>(method: string, path: string, data?: unknown): Promise<T> {
    const { origin } = new URL(test.info().project.use.baseURL ?? "");
    const answer = await this.page.context().request.fetch(`${origin}/api/v1${path}`, {
      method,
      data,
      headers: {
        Origin: origin,
        "X-CSRF-Token": this.token,
        "Idempotency-Key": crypto.randomUUID(),
      },
    });
    expect(answer.ok(), `${method} ${path}: ${await answer.text()}`).toBe(true);
    const body = answer.status() === 204 ? null : await answer.json();
    if (body?.csrf_token) this.token = body.csrf_token;
    return body as T;
  }
  /** A path of the community, or of the person when it does not begin with `/s`. */
  s<T = { id: string }>(method: string, path: string, data?: unknown) {
    return this.call<T>(method, `/spaces/${this.space}${path}`, data);
  }
  async opens(screen = "") {
    await this.page.goto(`/#/space/${this.space}${screen}`);
    await expect(this.page.getByRole("heading", { level: 1 })).toBeVisible();
  }
}

/** Two people in one community. Lina can teach Python to Tara, and Tara SQL to Lina. */
async function two(browser: Browser, faults: string[]) {
  const make = async (name: string) => {
    const one = new Member(await newBrowser(browser, faults, name));
    await one.call("POST", "/auth/register", {
      display_name: name,
      email: one.person.email,
      password: PASSWORD,
      time_zone: "Asia/Kolkata",
    });
    return one;
  };
  const lina = await make("Lina");
  const tara = await make("Tara");
  const space = await lina.call("POST", "/spaces", {
    name: "Robotics Club",
    time_zone: "Asia/Kolkata",
  });
  lina.space = tara.space = space.id;
  const { code } = await lina.s<{ code: string }>("POST", "/invites", {
    max_uses: 5,
    valid_days: 2,
  });
  await tara.call("POST", "/invites/accept", { code });
  const { items } = await tara.s<Skills>("GET", "/skills");
  const skill = (name: string) => items.find((one) => one.name === name)?.id ?? "";
  for (const [who, teaches, learns] of [
    [lina, "Python", "SQL"],
    [tara, "SQL", "Python"],
  ] as const) {
    who.id = (await who.s<{ my_membership_id: string }>("GET", "")).my_membership_id;
    await who.s("POST", "/me/skills", {
      skill_id: skill(teaches),
      direction: "teach",
      level: 3,
      open_to_requests: true,
    });
    await who.s("POST", "/me/skills", {
      skill_id: skill(learns),
      direction: "learn",
      level: 0,
      target_level: 2,
      study_together: true,
    });
  }
  const asks = (message: string, days = 2) =>
    lina.s("POST", "/requests", {
      to: tara.id,
      skill_id: skill("SQL"),
      starts_at: `${inDays(days, "18:00")}:00+05:30`,
      minutes: 60,
      kind: "teach",
      message,
    });
  return { lina, tara, skill, asks };
}

async function accessible(page: Page, where: string) {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((one) => one.finished.catch(() => {}))),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const found = violations
    .filter((one) => ["serious", "critical"].includes(one.impact ?? ""))
    .map((one) => `${one.id}: ${one.nodes.map((node) => node.html.slice(0, 160)).join(" | ")}`);
  expect(found, where).toEqual([]);
  await noSidewaysScrolling(page);
}

let faults: string[];
/** The server for these tests loads no lessons by itself. This is what `app.cli setup` does. */
test.beforeAll(() => {
  const load = [
    "from sqlalchemy.orm import Session",
    "from app.db import make_engine",
    "from seeds.resources import load_resources",
    "from tests.conftest import TEST_DATABASE_URL",
    "with Session(make_engine(TEST_DATABASE_URL)) as s, s.begin(): load_resources(s)",
  ].join("\n");
  execFileSync("uv", ["run", "python", "-c", load], {
    cwd: `${import.meta.dirname}/../../backend`,
    stdio: ["ignore", "ignore", "inherit"],
  });
});
test.beforeEach(() => {
  faults = [];
});
test.afterEach(() => expect(faults).toEqual([]));

test("a request is answered on Home, then confirmed there, and becomes progress", async ({
  browser,
  later,
}) => {
  const { lina, tara, asks } = await two(browser, faults);
  await asks("I am stuck on joins.");
  await tara.opens();
  const { page } = tara;
  await expect(
    page.getByRole("heading", { name: "Lina would like you to teach SQL" }),
  ).toBeVisible();
  await expect(page.getByText("I am stuck on joins.")).toBeVisible();
  await page.getByRole("button", { name: "Accept" }).click();
  await expect(page.getByRole("heading", { name: /^Teach SQL (to|with) Lina$/ })).toBeVisible();

  // The other person hears about it, and the notice leads to the session.
  await lina.opens();
  await lina.page.getByRole("button", { name: "Notifications, 1 new" }).click();
  await lina.page.getByRole("link", { name: /^Tara accepted your request about SQL/ }).click();
  await expect(lina.page).toHaveURL(/\/sessions$/);
  await expect(lina.page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();

  await later(72);
  await tara.opens();
  await expect(page.getByRole("heading", { name: /take place\?$/ })).toBeVisible();
  await page.getByRole("button", { name: "Yes, it did" }).click();
  await expect(page.getByRole("heading", { name: /take place\?$/ })).toHaveCount(0);
  const past = await lina.s<{ items: { id: string }[] }>("GET", "/sessions?when=past");
  await lina.s("POST", `/sessions/${past.items[0]?.id}/reflections`, { happened: true });
  await tara.opens("/progress");
  await page.reload();
  await expect(page.getByRole("heading", { name: "30 XP" })).toBeVisible();
  await expect(page.getByText("Taught in a session, SQL")).toBeVisible();
  await expect(page.locator(".progress-earned").getByText("First taught")).toBeVisible();
});

test("my XP rank and my place on the board are two different things", async ({ browser }) => {
  const { tara } = await two(browser, faults);
  const { page } = tara;
  const person = (id: string, display_name: string) => ({ id, display_name, portrait: null });
  const top = [
    { place: 1, person: person("a", "Ada"), xp: 50 },
    { place: 2, person: person("b", "Bo"), xp: 30 },
    { place: 2, person: person(tara.id, "Tara"), xp: 30 },
    { place: 4, person: person("c", "Cy"), xp: 20 },
    { place: 5, person: person("d", "Dee"), xp: 10 },
  ];
  let board = { joined: true, week_start: "2026-01-05", shown: true, needed: 5, top, me: top[2] };
  await page.route("**/leaderboard", (route) => route.fulfill({ json: board }));
  await tara.opens("/progress");
  await expect(page.locator(".progress-rank")).toContainText("Your XP rank: 1 of 8");
  await expect(page.locator(".progress-rank")).toContainText("50 XP more for rank 2");
  await expect(
    page.getByRole("heading", { name: "Place 2 of 5 this week in Robotics Club" }),
  ).toBeVisible();
  // Two people share a place, and mine is marked with a word.
  const lines = page.locator(".progress-places li");
  await expect(lines).toHaveCount(5);
  await expect(lines.nth(1)).toContainText("Place 2");
  await expect(lines.nth(2)).toContainText("Place 2");
  await expect(page.locator(".progress-places .is-me")).toContainText("You");
  await expect(page.locator(".progress-places .is-me")).toContainText("Tara");
  await accessible(page, "progress with a board");

  // Below ten places nobody knows how many there are, so no number is claimed.
  const ten = Array.from({ length: 10 }, (_, i) => ({
    place: i + 1,
    person: person(`p${i}`, `Person ${i + 1}`),
    xp: 200 - i,
  }));
  board = { ...board, top: ten, me: { place: 14, person: person(tara.id, "Tara"), xp: 5 } };
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Place 14 this week in Robotics Club", exact: true }),
  ).toBeVisible();
  await expect(lines).toHaveCount(11);
  await expect(lines.last()).toContainText("Place 14");
});

test("progress works with the keyboard alone", async ({ browser }) => {
  const { tara } = await two(browser, faults);
  await tara.opens("/progress");
  const { page } = tara;
  /** Presses Tab until the wanted part has the focus, as a person would. */
  const reach = async (
    name: string | RegExp,
    role: "button" | "spinbutton" | "textbox" = "button",
  ) => {
    const wanted = page.getByRole(role, { name });
    await expect(wanted).toBeVisible();
    for (let i = 0; i < 40; i++) {
      if (await wanted.evaluate((one) => one === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`Tab never reached ${name}`);
  };
  await reach("Write what I learned");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "What I learned" })).toBeVisible();
  await reach(/^Minutes/, "spinbutton");
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("45");
  await reach(/^What was it about/, "textbox");
  await page.keyboard.type("Lists and loops");
  await reach("Save");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Today: 45 minutes")).toBeVisible();
  await expect(page.getByText("Lists and loops")).toBeVisible();
  await expect(page.getByRole("heading", { name: "5 XP" })).toBeVisible();
  // The focus is back where the dialog was opened.
  await expect(page.getByRole("button", { name: "Change what I wrote" })).toBeFocused();

  await reach("Join the leaderboard");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "The board is still empty" })).toBeVisible();
  await reach("Leave the leaderboard");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Join the leaderboard" })).toBeVisible();
});

test("lessons are saved and finished, and a path leads to someone to learn with", async ({
  browser,
}) => {
  const { lina, tara, skill } = await two(browser, faults);
  for (const one of [lina, tara])
    await one.s("POST", "/me/skills", {
      skill_id: skill("Git"),
      direction: "learn",
      level: 0,
      target_level: 2,
      study_together: true,
    });
  await tara.opens(`/resources?skill=${skill("Python")}`);
  const { page } = tara;
  await expect(page.getByRole("heading", { name: "Learn Python", level: 1 })).toBeVisible();
  const open = page.getByRole("link", { name: /^Open the lesson.*opens in a new tab/ });
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", /noopener/);
  const lesson = page.getByRole("listitem").filter({ hasText: "An Informal Introduction" }).last();
  await lesson.getByRole("button", { name: /^Save\b/ }).click();
  await expect(lesson.getByRole("button", { name: /^Saved\b/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await lesson.getByRole("button", { name: /^Mark as finished/ }).click();
  await expect(lesson.getByRole("button", { name: /^Finished/ })).toBeVisible();
  await expect(page.getByText("Search on YouTube. Nobody checked these results.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Search on YouTube/ })).toHaveAttribute(
    "href",
    /^https:\/\/www\.youtube\.com\/results\?/,
  );

  await page.getByRole("link", { name: /^Python from zero, together/ }).click();
  await expect(page.getByRole("heading", { name: "Python from zero, for two" })).toBeVisible();
  await expect(page.getByText("You finished 1 of the 5 lessons.")).toBeVisible();
  await page.getByRole("radio", { name: "Git" }).click();
  await expect(page.getByRole("heading", { name: "Branches and merging" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Agree a time with Lina" })).toHaveAttribute(
    "href",
    new RegExp(`/ask/${lina.id}\\?skill=${skill("Git")}&kind=together$`),
  );
  await page.getByRole("link", { name: "Find someone to learn this with" }).click();
  await expect(page).toHaveURL(/\/find\?relationship=together&skill=/);
});

test("notifications are read, and stay in the list", async ({ browser }) => {
  const { tara, asks } = await two(browser, faults);
  await asks("I am stuck on joins.");
  await tara.opens();
  const { page } = tara;
  await page.getByRole("button", { name: "Notifications, 1 new" }).click();
  const box = page.getByRole("dialog", { name: "Notifications" });
  await expect(box.getByRole("heading", { name: "Questions for you" })).toBeVisible();
  await box.getByRole("button", { name: "Mark all as read" }).click();
  await expect(box.getByText("You have read everything.")).toBeVisible();
  await expect(box.getByRole("link", { name: /^Lina asks for a session about SQL/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeFocused();
});

for (const width of [1366, 390])
  test(`home, progress, resources and notifications are accessible at ${width}`, async ({
    browser,
  }) => {
    const { tara, skill, asks } = await two(browser, faults);
    await asks("I am stuck on joins.");
    const { page } = tara;
    await page.setViewportSize({ width, height: width > 700 ? 768 : 844 });
    await tara.opens();
    await expect(page.getByRole("button", { name: "Accept" })).toBeVisible();
    await accessible(page, "home");
    await page.getByRole("button", { name: /^Notifications/ }).click();
    await expect(page.getByRole("link", { name: /^Lina asks/ })).toBeVisible();
    await accessible(page, "notifications");
    await page.keyboard.press("Escape");
    await tara.opens("/progress");
    await expect(page.getByRole("heading", { name: "Achievements" })).toBeVisible();
    await accessible(page, "progress");
    await tara.opens("/resources");
    await expect(page.getByRole("heading", { name: "All skills with lessons" })).toBeVisible();
    await accessible(page, "resources");
    await tara.opens(`/resources?skill=${skill("Python")}`);
    await expect(page.getByRole("heading", { name: "Learn Python", level: 1 })).toBeVisible();
    await accessible(page, "lessons for one skill");
  });
