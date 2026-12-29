// People using their own browsers, and the steps that several journeys share.
import {
  type Browser,
  type BrowserContextOptions,
  expect,
  type Locator,
  type Page,
  test as base,
} from "@playwright/test";

export const PASSWORD = "correct horse battery";
const HOUR = 3_600_000;

/** Where the pages of the earlier interface are now: a place, and sometimes a tab in it. */
const PLACES: Record<string, [string, string?]> = {
  "Find people": ["Discover"],
  Requests: ["Sessions", "Requests"],
  "My skills and time": ["Profile"],
  People: ["Community", "People"],
  Skills: ["Community", "Skills"],
  Invites: ["Community", "Invites"],
  Account: ["Settings"],
};

/** The buttons and headings of other screens call people by their first name. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0]!;
const inPicture = (name: string) =>
  new RegExp(`^${firstName(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*,`);

export class Person {
  constructor(
    readonly page: Page,
    readonly name: string,
    readonly email: string,
  ) {}

  /** Use the navigation that this screen has: the bar, or the menu behind the portrait. */
  async go(to: string) {
    const { page } = this;
    const [place, part] = PLACES[to] ?? [to];
    const name = new RegExp(`^${place}( \\d+ waiting)?$`);
    await expect(page.locator("header.app-bar")).toBeVisible();
    await noSidewaysScrolling(page);
    const inBar = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name });
    if (await inBar.isVisible()) await inBar.click();
    else {
      await this.opensMenu();
      await page
        .getByRole("menuitem", { name })
        .or(page.getByRole("dialog").getByRole("link", { name }))
        .click();
      await expect(page.locator("dialog:modal, [role=menu]")).toHaveCount(0);
    }
    // Someone who does not organise the community has no tabs there, and can leave it.
    const tab = page.getByRole("tab", { name: new RegExp(`^${part}`) });
    const leave = page.getByRole("button", { name: /^Leave / });
    if (part) await expect(place === "Sessions" ? tab : tab.or(leave).or(page.getByRole("alert")).first()).toBeVisible();
    if (part && (await tab.isVisible())) await tab.click();
    await noSidewaysScrolling(page);
  }

  private async opensMenu() {
    const { page } = this;
    await page
      .getByRole("button", { name: /, menu$/ })
      .or(page.getByRole("button", { name: "Me", exact: true }))
      .click();
  }

  async signsOut() {
    const { page } = this;
    await this.opensMenu();
    await page
      .getByRole("menuitem", { name: "Sign out" })
      .or(page.getByRole("dialog").getByRole("button", { name: "Sign out" }))
      .click();
  }

  /**
   * Read the page again. What was read in the last 30 seconds is shown from memory, so what another
   * person has just done is not there before this.
   */
  async looksAgain() {
    await this.page.reload();
  }

  async press(name: string | RegExp) {
    await this.page.getByRole("button", { name, exact: typeof name === "string" }).click();
  }

  /** Into the sample that everyone shares, from the lower part of the guest page. */
  async opensSample(role: "member" | "organiser") {
    await this.page.goto("/#/demo");
    await this.press(`Open it as ${role === "member" ? "a member" : "an organiser"}`);
    await this.page.waitForURL(/#\/space\//);
  }

  /** Choose from a field that is searched. */
  async picksSkill(field: Locator, skill: string) {
    await field.click();
    await this.page.keyboard.type(skill);
    // The one that is chosen already says so after its name.
    await this.page.getByRole("option", { name: new RegExp(`^${skill}( ?chosen)?$`) }).click();
  }

  /** One of the two lists of skills. Its picker is open already when the list is empty. */
  async addSkill(side: "teach" | "learn", skill: string, level?: string) {
    await this.go("My skills and time");
    const title = side === "teach" ? "You can teach" : "You want to learn";
    const part = this.page.getByRole("region", { name: title, exact: true });
    const add = part.getByRole("button", { name: `Add a skill to ${side}` });
    const picker = part.getByLabel(`Skill to ${side}`);
    await expect(add.or(picker).first()).toBeVisible();
    if (await add.isVisible()) await add.click();
    await this.picksSkill(picker, skill);
    if (level)
      await part
        .getByRole("group", { name: `Your level in ${skill}` })
        .getByRole("button", { name: level, exact: true })
        .click();
    await expect(this.skill(skill)).toBeVisible();
    // A new skill to learn stays open, with every level in it. Closed, it says where one is.
    if (side === "learn") await this.press(`Close ${skill}`);
  }

  async teaches(skill: string, level = "Advanced") {
    await this.addSkill("teach", skill, level);
    await expect(this.skill(skill)).toContainText(level);
  }

  async wants(skill: string) {
    await this.addSkill("learn", skill);
    await expect(this.skill(skill)).toContainText("New to it");
  }

  skill(name: string) {
    return this.page.getByRole("listitem", { name, exact: true });
  }

  /** On the profile, where the skills are. */
  async addsGoal(text: string, skill: string) {
    // A message stays while the pointer is on it, and could lie over the button.
    await this.page.mouse.move(0, 0);
    await this.press("Add a goal");
    const dialog = this.page.getByRole("dialog", { name: "Add a goal" });
    await dialog.getByLabel("What do you want to be able to do?").fill(text);
    await this.picksSkill(dialog.getByLabel("Skill for this goal"), skill);
    await dialog.getByRole("button", { name: "Add goal" }).click();
    await expect(dialog).toBeHidden();
  }

  /** The list of exact times on the profile, opened on the tab for free time. */
  async exactTimes() {
    await this.press(/^(See or add exact times|Add an exact time)$/);
    return this.page.getByRole("list", { name: "Your free time" });
  }

  async isFree(day: string, from: string, until: string) {
    await this.go("My skills and time");
    await this.page.getByRole("tab", { name: "Free time" }).click();
    const list = await this.exactTimes();
    const dialog = this.page.getByRole("dialog");
    await dialog.getByLabel("Day", { exact: true }).selectOption(day);
    await dialog.getByLabel("From").fill(from);
    await dialog.getByLabel("Until").fill(until);
    await dialog.getByRole("button", { name: "Add free time" }).click();
    await expect(list).toContainText(`${day} ${from} to ${until}`);
    await this.page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }

  /** Set a day and a start in the month, as on the page for asking: "2027-01-05T18:00". */
  async picks(at: string, scope: Page | Locator = this.page) {
    const [date, time] = at.split("T") as [string, string];
    const day = new Date(`${date}T12:00:00Z`);
    const month = day.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
    const button = scope.getByRole("button", { name: new RegExp(`^${day.getUTCDate()} ${month}, `) });
    await expect(scope.locator(".ui-month")).toBeVisible();
    for (const turn of [/next month/i, /previous month/i]) {
      if (await button.isVisible()) break;
      await scope.getByRole("button", { name: turn }).click();
    }
    await button.click();
    await scope.getByRole("combobox", { name: /^(Another start|Start)/ }).selectOption({ label: time });
  }

  /** A request that waits, or one that is over, by its sentence. */
  request(what: string | RegExp, state: string | RegExp = /can answer\s+until/) {
    return this.page
      .getByRole("article")
      .or(this.page.getByRole("listitem"))
      .filter({ has: this.page.getByRole("heading", { name: what }) })
      .filter({ hasText: state });
  }

  /** Choose someone in the picture of who fits, and return what is said about them. */
  async suggestion(name: string) {
    await this.page
      .getByRole("group", { name: /Choose (one|someone) to see/ })
      .getByRole("button", { name: inPicture(name) })
      .first()
      .click();
    return this.page.getByRole("region", { name, exact: true });
  }

  /** Ask for the time that the page offers, and return to the request that was sent. */
  async asksFor(skill: string, teacher: Person, at?: string) {
    const first = firstName(teacher.name);
    await this.looksAgain();
    await this.go("Find people");
    const who = await this.suggestion(teacher.name);
    await expect(who.getByRole("heading", { level: 2 })).toContainText(skill);
    await who.getByRole("link", { name: `Find a time with ${first}` }).click();
    await expect(this.page.getByRole("heading", { level: 1 })).toHaveText(
      `Learn ${skill} with ${first}`,
    );
    if (at) await this.picks(at);
    await this.press(`Ask ${first}`);
    await expect(this.page.getByRole("heading", { name: `${first} has your request` })).toBeVisible();
    await this.page.getByRole("link", { name: "See your requests" }).click();
    await expect(this.request(`You asked ${teacher.name} to teach you ${skill}`)).toBeVisible();
  }

  async accepts(what: string | RegExp) {
    await this.looksAgain();
    await this.go("Requests");
    const card = this.page.getByRole("article").filter({ hasText: what }).first();
    await card.getByRole("button", { name: "Accept" }).click();
    await expect(this.page).toHaveURL(/\/sessions(\/[0-9a-f-]+)?$/);
  }

  /** By its title, among the coming sessions or the past ones. */
  async opensSession(title: string, { past = false, last = false } = {}) {
    const { page } = this;
    await this.looksAgain();
    await this.go("Sessions");
    if (past) await page.getByRole("tab", { name: "Past" }).click();
    const row = page.getByRole("link").filter({ has: page.getByText(title) });
    const next = page
      .getByRole("region", { name: "Your next session" })
      .filter({ hasText: title })
      .getByRole("link", { name: "Open the session" });
    const found = row.or(next);
    await (last ? found.last() : found.first()).click();
    await expect(page.getByRole("region", { name: "This session" })).toBeVisible();
  }

  /** A session that is over and waits for my answer is listed as a question. */
  async answers(skill: string, other: string, { last = false } = {}) {
    await this.looksAgain();
    await this.go("Sessions");
    const asked = this.page
      .getByRole("listitem")
      .filter({
        has: this.page.getByRole("heading", { name: `Did ${skill} with ${firstName(other)} take place?` }),
      })
      .getByRole("link", { name: "Answer" });
    await (last ? asked.last() : asked.first()).click();
  }

  async saysItTookPlace(level?: string) {
    await this.page.getByRole("radio", { name: /^Yes, it took place/ }).check({ force: true });
    if (level) await this.page.getByLabel(/^Your level in/).selectOption(level);
    await this.press("Save my answer");
  }
}

/** Wait for what fades in. Until then its text is paler than anyone will read. */
export async function settled(page: Page) {
  await page.evaluate(async () => {
    // Two frames first, because what was just added may not have begun to appear yet.
    for (let n = 0; n < 2; n++) await new Promise(requestAnimationFrame);
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((one) => one.effect?.getComputedTiming().iterations !== Infinity)
        .map((one) => one.finished),
    );
  });
}

/** Everything fits the width of the screen (criterion 5.2). */
export async function noSidewaysScrolling(page: Page) {
  // After two frames, because the page may have just been made narrower and not drawn yet.
  const extra = await page.evaluate(async () => {
    for (let n = 0; n < 2; n++) await new Promise(requestAnimationFrame);
    return document.documentElement.scrollWidth - document.documentElement.clientWidth;
  });
  // Says which part is too wide, so that it can be found.
  const wide =
    extra > 0
      ? await page.evaluate(() =>
          [...document.querySelectorAll("main *, header *")]
            .filter((one) => one.getBoundingClientRect().right > innerWidth + 1)
            .slice(0, 4)
            .map((one) => `${one.tagName}.${one.className}`),
        )
      : [];
  expect(extra, `sideways scrolling at ${page.url()}, from ${wide}`).toBeLessThanOrEqual(0);
}

/** A local date and time for a form, some days from now. */
export function inDays(days: number, time: string): string {
  const day = new Date(Date.now() + days * 24 * HOUR);
  return `${day.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}T${time}`;
}

/** The name of the day after tomorrow. A free evening today may be over, or begin too soon. */
export const SOON = new Date(Date.now() + 48 * HOUR).toLocaleDateString("en-GB", {
  weekday: "long",
  timeZone: "Asia/Kolkata",
});

type Fixtures = {
  register: (name: string) => Promise<Person>;
  /** Move the server and every browser this many hours ahead of the real time. */
  later: (hours: number) => Promise<void>;
};

export const test = base.extend<Fixtures>({
  register: async ({ browser }, use) => {
    const faults: string[] = [];
    const pages: Page[] = [];
    await use(async (name) => {
      const person = await newBrowser(browser, faults, name);
      pages.push(person.page);
      const { page } = person;
      await page.goto("/");
      await page.getByRole("link", { name: "Create an account", exact: true }).first().click();
      await page.getByLabel("Name others will see").fill(name);
      await page.getByLabel("Email").fill(person.email);
      await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
      await person.press("Create account");
      // The first steps are offered. These people go on to the page for communities instead.
      await expect(page).toHaveURL(/#\/welcome/);
      // That page chooses its first step itself. Leaving before then would lead back to it.
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.goto("/#/communities");
      await expect(page.getByRole("heading", { name: "Find your first community" })).toBeVisible();
      await noSidewaysScrolling(page);
      return person;
    });
    for (const page of pages) await page.context().close();
    // Nothing went outside, and no page had an error that people would not see.
    expect(faults).toEqual([]);
  },
  later: async ({ request, browser }, use) => {
    const move = async (hours: number) => {
      await request.post(`/test/clock/${hours}`);
      const time = new Date(Date.now() + hours * HOUR);
      for (const context of browser.contexts())
        for (const page of context.pages()) {
          await page.clock.setFixedTime(time);
          await page.reload();
        }
    };
    await use(move);
    await request.post("/test/clock/0");
  },
});

export async function newBrowser(
  browser: Browser,
  faults: string[],
  name: string,
  options: BrowserContextOptions = {},
) {
  // A context made by hand does not take the size of the project by itself.
  const { viewport, isMobile, hasTouch } = base.info().project.use;
  const context = await browser.newContext({ viewport, isMobile, hasTouch, ...options });
  await context.route("**/*", (route) => {
    const { hostname } = new URL(route.request().url());
    if (hostname === "127.0.0.1") return route.continue();
    faults.push(`asked for ${route.request().url()}`);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => faults.push(`${name}: ${error.message}`));
  page.on("console", (message) => {
    // The browser itself reports each refusal. Those are expected, and shown on the page.
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource"))
      faults.push(`${name}: ${message.text()}`);
  });
  return new Person(page, name, `${crypto.randomUUID()}@example.com`);
}

/** The first person creates a space, and the others join with its code. */
export async function together(people: Person[], space = "Robotics Club") {
  const [first, ...others] = people;
  if (!first) return;
  await first.page.getByRole("textbox", { name: /^Name/ }).fill(space);
  await first.press("Create");
  await expect(first.page.getByRole("heading", { name: `Welcome to ${space}` })).toBeVisible();
  await first.go("Invites");
  await first.press("Create an invite");
  const code = await first.page.locator("code").innerText();
  for (const person of others) {
    await person.page.getByLabel("Invite code").fill(code);
    await person.press("Join");
    await expect(person.page.getByRole("heading", { name: `Welcome to ${space}` })).toBeVisible();
  }
  await first.page.reload();
}

export { expect };
