// People using their own browsers, and the steps that several journeys share.
import { type Browser, expect, type Page, test as base } from "@playwright/test";

export const PASSWORD = "correct horse battery";
const HOUR = 3_600_000;

export class Person {
  constructor(
    readonly page: Page,
    readonly name: string,
    readonly email: string,
  ) {}

  async go(tab: string) {
    await this.page.getByRole("link", { name: tab, exact: true }).click();
  }

  async press(name: string | RegExp) {
    await this.page.getByRole("button", { name, exact: typeof name === "string" }).click();
  }

  async teaches(skill: string, level = "Advanced") {
    await this.go("My skills and time");
    const form = this.page.locator("form", { hasText: "Skill to teach" });
    await form.getByLabel("Skill to teach").selectOption(skill);
    await form.getByLabel("My level").selectOption(level);
    await form.getByRole("button").click();
    await expect(this.page.getByRole("listitem").filter({ hasText: `${skill}: ${level}` })).toBeVisible();
  }

  async wants(skill: string) {
    await this.go("My skills and time");
    const form = this.page.locator("form", { hasText: "Skill to learn" });
    await form.getByLabel("Skill to learn").selectOption(skill);
    await form.getByRole("button").click();
    await expect(this.page.getByRole("listitem").filter({ hasText: `${skill}: New` })).toBeVisible();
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

  suggestion(name: string) {
    return this.page.getByRole("article").filter({ hasText: `${name}:` });
  }

  /** Ask for the time that the page offers, and return to the request that was sent. */
  async asksFor(skill: string, teacher: Person, at?: string) {
    await this.go("Find people");
    const card = this.suggestion(teacher.name).filter({ hasText: `Teaches ${skill}` });
    await card.getByText(`Ask ${teacher.name} to teach me`).click();
    if (at) await card.getByLabel("When to learn").fill(at);
    await card.getByRole("button", { name: `Send request to ${teacher.name}` }).click();
    await expect(this.page.getByRole("heading", { name: `${skill} with ${teacher.name}: waiting` })).toBeVisible();
  }

  async accepts(what: string) {
    await this.go("Overview");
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
      await person.press("I need an account");
      await page.getByLabel("Name others will see").fill(name);
      await page.getByLabel("Email").fill(person.email);
      await page.getByLabel("Password").fill(PASSWORD);
      await person.press("Create account");
      await expect(page.getByRole("heading", { name: "Your spaces" })).toBeVisible();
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

export async function newBrowser(browser: Browser, faults: string[], name: string) {
  const context = await browser.newContext();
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
  return new Person(page, name, `${name}-${crypto.randomUUID()}@example.com`.toLowerCase());
}

/** The first person creates a space, and the others join with its code. */
export async function together(people: Person[], space = "Robotics Club") {
  const [first, ...others] = people;
  if (!first) return;
  await first.page.getByLabel("Name").fill(space);
  await first.press("Create");
  await expect(first.page.getByRole("heading", { name: space })).toBeVisible();
  await first.go("People");
  await first.press("Create an invite");
  const code = await first.page.locator("code").innerText();
  for (const person of others) {
    await person.page.getByLabel("Invite code").fill(code);
    await person.press("Join");
    await expect(person.page.getByRole("heading", { name: space })).toBeVisible();
  }
  await first.page.reload();
}

export { expect };
