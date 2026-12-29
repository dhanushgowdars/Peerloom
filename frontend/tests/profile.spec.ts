// The first steps, my profile and my community, through the real server.
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect, newBrowser, noSidewaysScrolling, PASSWORD, test } from "./people";

type Api = (method: string, path: string, data?: object) => Promise<any>;

/** A new account in its own browser. The form for it belongs to another screen. */
async function someone(browser: Browser, name: string, faults: string[] = [], options = {}) {
  const person = await newBrowser(browser, faults, name, options);
  const { page } = person;
  await page.goto("/");
  let token = "";
  const api: Api = async (method, path, data) => {
    const answer = await page.request.fetch(`/api/v1${path}`, {
      method,
      data,
      headers: {
        Origin: new URL(page.url()).origin,
        "Idempotency-Key": crypto.randomUUID(),
        "X-CSRF-Token": token,
      },
    });
    expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true);
    return answer.status() === 204 ? null : answer.json();
  };
  const email = `${crypto.randomUUID()}@example.com`;
  const entry = { display_name: name, email, password: PASSWORD, time_zone: "Asia/Kolkata" };
  token = (await api("POST", "/auth/register", entry)).csrf_token;
  return Object.assign(person, { api });
}

/** Someone who looks after a community, teaches one skill, and has a code for others. */
async function community(browser: Browser, name = "Robotics Club") {
  const host = await someone(browser, "Asha Rao");
  const space = await host.api("POST", "/spaces", { name, time_zone: "Asia/Kolkata" });
  const list = await host.api("GET", `/spaces/${space.id}/skills?limit=100&q=SQL`);
  const sql = list.items.find((one: { name: string }) => one.name === "SQL").id;
  const mine = `/spaces/${space.id}/me`;
  await host.api("POST", `${mine}/skills`, { skill_id: sql, direction: "teach", level: 3 });
  await host.api("PUT", `${mine}/availability`, {
    time_zone: "Asia/Kolkata",
    slots: [{ weekday: 0, start: "18:00", end: "21:00" }],
  });
  const { code } = await host.api("POST", `/spaces/${space.id}/invites`, {
    max_uses: 20,
    valid_days: 7,
  });
  return { host, id: space.id as string, code: code as string, sql: sql as string };
}

const open = async (page: Page, path: string) => {
  await page.goto(`/#/${path}`);
  await page.reload();
};
const title = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
const on = (page: Page) => page.getByRole("link", { name: "Continue", exact: true }).click();

async function accessible(page: Page, where: string) {
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found = violations
    .filter((one) => ["serious", "critical"].includes(one.impact ?? ""))
    .map((one) => `${one.id}: ${one.nodes.map((node) => node.html.slice(0, 160)).join(" | ")}`);
  expect(found, where).toEqual([]);
  await noSidewaysScrolling(page);
}

test("the first steps, from a code to someone to ask", async ({ browser }) => {
  const { host, code } = await community(browser);
  const mira = await someone(browser, "Mira Iyer");
  const { page } = mira;
  await open(page, "welcome");
  await title(page, /^Hello Mira/);
  await page.getByLabel("Invite code").fill("NOT-A-CODE");
  await mira.press("Join");
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("Invite code").fill(code);
  await mira.press("Join");

  await title(page, "What do you want to learn?");
  await mira.press("SQL");
  await title(page, "So you want to learn SQL");
  await expect(page.getByRole("radio", { name: "New to it" })).toBeChecked();
  await expect(page.getByText("1 person here could help you")).toBeVisible();
  await page.getByRole("switch", { name: /also learning it/ }).click();
  await on(page);

  await title(page, "When are you usually free?");
  // Nothing is guessed: the week is empty until someone fills it.
  await expect(page.getByRole("link", { name: "Skip this step" })).toBeVisible();
  await mira.press(/^Weekday evenings/);
  await expect(page.getByText("15 hours a week. 1 person who fits you is free then too.")).toBeVisible();
  // It is saved, and someone who comes back is at the same step.
  await open(page, "welcome");
  await title(page, "When are you usually free?");
  await expect(page.getByRole("button", { name: /^Weekday evenings/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await on(page);

  await title(page, "Which languages can you learn in?");
  await expect(page.getByRole("link", { name: "Skip this step" })).toBeVisible();
  await page.getByRole("button", { name: /English/ }).click();
  // How well is part of the answer, so it is asked and not assumed.
  await page.getByRole("radio", { name: "Fluent" }).check();
  await on(page);
  await page.getByRole("link", { name: "Skip this step" }).click();
  await title(page, "What do you study, and where?");
  await page.getByRole("textbox", { name: /^City/ }).fill("Pune");
  await page.getByRole("textbox", { name: /^City/ }).blur();
  await expect(page.getByText("Pune", { exact: true })).toBeVisible();
  await on(page);
  await page.getByRole("link", { name: "Nothing yet, and that is fine" }).click();
  await title(page, "How should others see you?");
  await expect(page.getByRole("radio", { name: "Your initials" })).toBeChecked();
  await page.getByRole("radio", { name: "Drawing 7", exact: true }).check({ force: true });
  await on(page);

  await expect(page.getByText(/You are both free on Monday from 18:00/)).toBeVisible();
  await page.getByRole("link", { name: "Find a time with Asha" }).click();
  await expect(page).toHaveURL(/\/ask\//);
  const about = await mira.api("GET", "/me/learner-profile");
  expect(about).toMatchObject({ city: "Pune", portrait: expect.stringContaining("7") });
  expect(about.languages).toHaveLength(1);
  await host.page.context().close();
  await page.context().close();
});

test("without a community, and for someone who does not know where to start", async ({
  browser,
}) => {
  const lee = await someone(browser, "Lee");
  const { page } = lee;
  await open(page, "welcome");
  await page.getByRole("link", { name: "Not now" }).click();
  // Skills and time have no place without a community, so they are not asked.
  await title(page, "Which languages can you learn in?");
  await open(page, "welcome/community");
  await page.getByText("Start a new one").click();
  await page.getByLabel("Its name").fill("Three friends");
  await lee.press("Start it");
  await lee.press("I don't know where to start");
  await page.getByRole("button", { name: /^Python/ }).click();
  await title(page, "So you want to learn Python");
  await open(page, "welcome/ready");
  await title(page, "Now you need someone to learn with");
  await page.getByRole("link", { name: "Invite members" }).click();
  await expect(page.getByRole("heading", { name: "Bring someone in" })).toBeVisible();
  await page.context().close();
});

test("the profile is changed in place, and shown as others see it", async ({ browser }) => {
  const { host, id } = await community(browser);
  const { page } = host;
  await open(page, `space/${id}/profile`);
  await title(page, "Asha Rao");

  await host.press("Change SQL");
  const sql = page.getByRole("listitem", { name: "SQL" });
  await sql.getByRole("radio", { name: "Working" }).check();
  await host.press("One more");
  await expect(page.getByText("At most 4 sessions a week")).toBeVisible();

  await host.press("Add a goal");
  const dialog = page.getByRole("dialog", { name: "Add a goal" });
  await dialog.getByLabel("What do you want to be able to do?").fill("Teach a whole evening");
  await dialog.getByLabel("Skill for this goal").click();
  await page.getByRole("option", { name: "SQL" }).click();
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await host.press("Mark as achieved");
  await expect(page.getByText("Achieved", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Free time" }).click();
  await expect(page.getByRole("heading", { name: "3 hours a week" })).toBeVisible();
  await host.press("See or add exact times");
  await page.getByLabel("Day", { exact: true }).selectOption({ label: "Sunday" });
  await page.getByLabel("From").fill("10:15");
  await page.getByLabel("Until").fill("11:45");
  await host.press("Add free time");
  await expect(page.getByRole("list", { name: "Your free time" })).toContainText("10:15 to 11:45");
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: "About you" }).click();
  await host.press("Add studies and place");
  await page.getByRole("textbox", { name: /^City/ }).fill("Mysuru");
  await page.getByRole("textbox", { name: /^City/ }).blur();
  await host.press("Close studies and place");
  await expect(page.getByRole("region", { name: "Studies and place" })).toContainText("Mysuru");
  await host.press("As others see you");
  const seen = page.getByRole("dialog", { name: "As others see you" });
  await expect(seen).toContainText("Mysuru");
  await expect(seen).not.toContainText("Teach a whole evening");
  await page.keyboard.press("Escape");
  await page.getByRole("switch", { name: /^Members of my communities/ }).click();
  await expect(page.getByText(/^Hidden\. Others see only/)).toBeVisible();
  await host.press("As others see you");
  await expect(seen).toContainText("They see nothing more about you.");
  await expect(seen).not.toContainText("Mysuru");

  // A refused change is said, and goes back to what is saved.
  await page.keyboard.press("Escape");
  await page.route(`**/spaces/${id}/me`, (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.continue(),
  );
  await page.getByRole("tab", { name: "Skills and goals" }).click();
  await host.press("One more");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("At most 4 sessions a week")).toBeVisible();
  await page.context().close();
});

test("an organiser invites, promotes and removes, and someone leaves", async ({ browser }) => {
  const { host, id } = await community(browser);
  const { page } = host;
  const place = `space/${id}/community`;
  await open(page, place);
  await host.press("Leave Robotics Club");
  await expect(page.getByRole("dialog", { name: "You cannot leave yet" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Invite members" }).click();
  await page.getByLabel("For how many people").selectOption({ label: "5 people" });
  await host.press("Create an invite");
  const code = await page.locator("code").innerText();
  await expect(page.getByText(/^It is shown only now\. It works for 5 people/)).toBeVisible();

  const mira = await someone(browser, "Mira Iyer");
  await mira.api("POST", "/invites/accept", { code });
  const ben = await someone(browser, "Ben");
  await ben.api("POST", "/invites/accept", { code });

  await open(page, place);
  const row = (name: string) =>
    page.getByRole("list", { name: "People" }).getByRole("listitem").filter({ hasText: name });
  await page.getByLabel("Find by name or skill").fill("sql");
  await expect(page.getByText("1 person", { exact: true })).toBeVisible();
  await expect(row("Asha")).toContainText("SQL");
  await page.getByLabel("Find by name or skill").fill("");

  await host.press("Manage Mira Iyer");
  await page.getByRole("menuitem", { name: "Make an organiser" }).click();
  await host.press("Make an organiser");
  await expect(row("Mira")).toContainText("Organiser");
  await host.press("Manage Ben");
  await page.getByRole("menuitem", { name: "Remove from the community" }).click();
  await expect(page.getByText("No session, request or other person is affected.")).toBeVisible();
  await host.press("Remove Ben");
  await expect(row("Ben")).toHaveCount(0);

  // Now someone else looks after it, so leaving is possible.
  await host.press("Leave Robotics Club");
  await host.press("Leave");
  await expect(page).not.toHaveURL(new RegExp(id));

  // A member sees people, and none of the parts for organisers.
  await mira.api("PATCH", `/spaces/${id}`, { name: "Robots" });
  await open(mira.page, `${place}/settings`);
  await expect(mira.page.getByLabel("Name", { exact: true })).toHaveValue("Robots");
  await open(mira.page, `${place}/skills`);
  await expect(mira.page.getByRole("heading", { name: "Nobody has listed a skill yet" })).toBeVisible();
  for (const one of [host, mira, ben]) await one.page.context().close();
});

test("a private pair shows only what a pair has", async ({ browser, later }) => {
  const { sql } = await community(browser);
  const [ana, ben] = [await someone(browser, "Ana"), await someone(browser, "Ben")];
  const show = {
    languages: false,
    country: false,
    city: false,
    institution: false,
    department: false,
  };
  const publish = (who: { api: Api }, name: string, skill: object) =>
    who.api("PUT", "/me/discovery", {
      public_name: name,
      show,
      usual_times: [],
      skills: [{ skill_id: sql, ...skill }],
    });
  await publish(ana, "Ana", { direction: "teach", level: 3 });
  await publish(ben, "Benny", { direction: "learn", level: 0, target_level: 2 });
  await later(25); // People can connect a day after they join.
  const found = await ben.api("GET", `/discover?skill_id=${sql}`);
  const to = found.items.find((one: any) => one.person.display_name === "Ana").person.id;
  await ben.api("POST", "/contacts", { to, skill_id: sql, kind: "learn_from" });
  const { items } = await ana.api("GET", "/contacts");
  await ana.api("POST", `/contacts/${items[0].id}/accept`);
  const pair = (await ana.api("GET", "/pairs")).items[0].space_id;

  const { page } = ana;
  await open(page, `space/${pair}/community`);
  await expect(page.getByRole("heading", { name: "This is just the two of you" })).toBeVisible();
  await open(page, `space/${pair}/profile`);
  await expect(page.getByText(/^Benny can see your skills and levels/)).toBeVisible();
  await page.getByRole("tab", { name: "About you" }).click();
  await ana.press(/^(Add|Change) how you learn/);
  await expect(page.getByText("What helps you learn? Choose any.")).toBeVisible();
  await expect(page.getByText("Who would you like to learn with?")).toHaveCount(0);
  await accessible(page, "a pair");

  // Once the other person has left, it can be read and not changed.
  const theirs = (await ben.api("GET", "/pairs")).items[0].my_membership_id;
  await ben.api("DELETE", `/spaces/${pair}/members/${theirs}`);
  await open(page, `space/${pair}/profile`);
  await expect(page.getByText("This has ended")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add/ })).toHaveCount(0);
  await page.context().close();
  await ben.page.context().close();
});

test("the first steps and the week with a keyboard only", async ({ browser }) => {
  const { code } = await community(browser);
  const { page } = await someone(browser, "Noor");
  const { keyboard } = page;
  /** Go forward with Tab, and stop where a person would hear this name. */
  const reach = async (name: string | RegExp) => {
    for (let i = 0; i < 60; i++) {
      await keyboard.press("Tab");
      const at = page.locator(":focus");
      if ((await at.count()) !== 1) continue;
      const said = await at.evaluate(
        (one) =>
          one.getAttribute("aria-label") ??
          (one as HTMLInputElement).labels?.[0]?.textContent ??
          one.textContent ??
          "",
      );
      if (typeof name === "string" ? said.trim().startsWith(name) : name.test(said)) {
        // Whatever has the focus is shown, with an outline or a ring.
        const ring = await at.evaluate((one) => {
          const seen = [one, one.parentElement, one.nextElementSibling].filter(Boolean);
          return seen.some((it) => {
            const css = getComputedStyle(it as Element);
            return css.outlineStyle !== "none" || css.boxShadow !== "none";
          });
        });
        expect(ring, `the focus on ${said}`).toBe(true);
        return;
      }
    }
    throw new Error(`Tab does not reach ${name}`);
  };
  await open(page, "welcome");
  await title(page, /^Hello Noor/);
  await reach("Invite code");
  await keyboard.type(code);
  await keyboard.press("Enter");
  await title(page, "What do you want to learn?");
  await reach("SQL");
  await keyboard.press("Enter");
  await title(page, "So you want to learn SQL");
  await expect(page.locator("#welcome-title")).toBeFocused();
  await reach("Continue");
  await keyboard.press("Enter");
  await title(page, "When are you usually free?");
  await reach(/^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d\d:\d\d$/);
  await keyboard.press("Space"); // The first half hour, and then the last one: the same.
  await keyboard.press("Space");
  await expect(page.getByText(/^0\.5 hours a week/)).toBeVisible();
  await reach("Continue");
  await keyboard.press("Enter");
  await title(page, "Which languages can you learn in?");
  await page.context().close();
});

const SIZES = [
  [1534, 729],
  [1440, 900],
  [1366, 768],
  [390, 844],
  [360, 800],
] as const;

for (const [width, height] of SIZES)
  test(`every page is accessible at ${width}, also with the longest names`, async ({ browser }) => {
    const phone = width < 700;
    const { host, id } = await community(browser, "The W".padEnd(80, "w"));
    const faults: string[] = [];
    const long = await someone(browser, "Wilhelmina".padEnd(80, "m"), faults, {
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
    });
    const { page } = long;
    const { code } = await host.api("POST", `/spaces/${id}/invites`, { max_uses: 5, valid_days: 1 });
    await long.api("POST", "/invites/accept", { code });
    const people = await host.api("GET", `/spaces/${id}/members`);
    const mine = people.items.find((one: any) => one.role === "member").id;
    await host.api("PATCH", `/spaces/${id}/members/${mine}`, { role: "organiser" });
    for (const step of [
      "community",
      "learn",
      "time",
      "languages",
      "how",
      "studies",
      "teach",
      "portrait",
      "ready",
    ]) {
      await open(page, `welcome/${step}`);
      await title(page, /./);
      await accessible(page, step);
      if (step === "ready") continue;
      const next = page.locator(".welcome-ask > footer a").last();
      await expect(next).toBeInViewport({ ratio: 1 });
    }
    for (const path of [
      "profile",
      "profile?part=time",
      "profile?part=about",
      "community",
      "community/skills",
      "community/invites",
      "community/settings",
    ]) {
      await open(page, `space/${id}/${path}`);
      await title(page, /./);
      await accessible(page, path);
      if (!phone) continue;
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("main :is(.ui-button, input[type=search], select)")]
          .filter((one) => one.offsetHeight && one.offsetHeight < 44)
          .map((one) => `${one.textContent} ${one.offsetHeight}`),
      );
      expect(small, path).toEqual([]);
    }
    expect(faults).toEqual([]);
    await page.context().close();
    await host.page.context().close();
  });
