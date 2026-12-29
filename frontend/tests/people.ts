// People using their own browsers, and the steps that several journeys share.
import {
  type Browser,
  type BrowserContextOptions,
  expect,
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
  Organise: ["Community", "Organise"],
  Account: ["Settings"],
};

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

  async press(name: string | RegExp) {
    await this.page.getByRole("button", { name, exact: typeof name === "string" }).click();
  }

  /** One of the two lists of skills. Its form is open already when the list is empty. */
  async addSkill(side: "teach" | "learn", skill: string, level?: string) {
    await this.go("My skills and time");
    const part = this.page.locator(`.side-of.${side}`);
    await expect(part).toBeVisible();
    const add = part.getByRole("button", { name: `Add a skill to ${side}` });
    if (await add.isVisible()) await add.click();
    await part.getByLabel(`Skill to ${side}`).selectOption(skill);
    if (level) await part.getByLabel("My level").selectOption(level);
    await part.getByRole("button", { name: `Add to ${side}` }).click();
    await expect(part.getByRole("listitem", { name: skill, exact: true })).toBeVisible();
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

  async isFree(day: string, from: string, until: string) {
    await this.go("My skills and time");
    const form = this.page.locator("form", { hasText: "From" });
    await form.getByLabel("Day").selectOption(day);
    await form.getByLabel("From").fill(from);
    await form.getByLabel("Until").fill(until);
    await form.getByRole("button", { name: "Add free time" }).click();
    await expect(this.page.getByText(`${day} ${from} to ${until}`)).toBeVisible();
  }

  /** Its state is drawn as a thread, and is also in the heading for screen readers. */
  request(what: string, state: string) {
    return this.page
      .getByRole("article")
      .filter({ has: this.page.getByRole("heading", { name: what }) })
      .filter({ hasText: `: ${state}` });
  }

  suggestion(name: string) {
    return this.page
      .getByRole("article")
      .filter({ has: this.page.getByRole("heading", { name: `${name} teaches` }) });
  }

  /** Ask for the time that the page offers, and return to the request that was sent. */
  async asksFor(skill: string, teacher: Person, at?: string) {
    await this.go("Find people");
    const card = this.suggestion(teacher.name).filter({ hasText: `teaches ${skill}` });
    await card.getByRole("button", { name: `Ask ${teacher.name} to teach me` }).click();
    if (at) await card.getByLabel("When to learn").fill(at);
    await card.getByRole("button", { name: `Send request to ${teacher.name}` }).click();
    await expect(this.request(`${skill} with ${teacher.name}`, "waiting")).toBeVisible();
  }

  async accepts(what: string) {
    await this.go("Home");
    await this.page.getByRole("link", { name: "1 request to answer" }).click();
    const card = this.page.getByRole("article").filter({ hasText: what }).first();
    await card.getByRole("button", { name: "Accept" }).click();
    await expect(this.page.getByRole("heading", { name: "Coming sessions" })).toBeVisible();
  }

  async opensSession(name: string) {
    await this.go("Sessions");
    await this.page.getByRole("link", { name }).click();
  }

  async saysItTookPlace(level?: string) {
    await this.page.getByLabel("Yes, it took place").check();
    if (level) await this.page.getByLabel(/^My level in/).selectOption(level);
    await this.press("Save my answer");
  }
}

/** Everything fits the width of the screen (criterion 5.2). */
export async function noSidewaysScrolling(page: Page) {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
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
      await page.getByRole("link", { name: "create an account", exact: true }).click();
      await page.getByLabel("Name others will see").fill(name);
      await page.getByLabel("Email").fill(person.email);
      await page.getByLabel("Password").fill(PASSWORD);
      await person.press("Create account");
      await expect(page.getByRole("heading", { name: "Your spaces" })).toBeVisible();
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
  await first.go("Organise");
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
