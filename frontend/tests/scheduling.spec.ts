// Agreeing a time, the list of sessions, and one session, through the real server.
// With PEERLOOM_PICTURES=<folder>, every screen that is checked is also saved there.
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Locator, Page } from "@playwright/test";
import { expect, newBrowser, noSidewaysScrolling, PASSWORD, settled, test as base } from "./people";

const ZONE = "Asia/Kolkata";
type Answer = Record<string, any>;

/** Someone with their own browser. What other screens are for is done through the API. */
class Member {
  membership = "";
  space = "";
  private csrf = "";
  constructor(
    readonly page: Page,
    readonly name: string,
  ) {}

  async api(method: string, path: string, data?: object, status?: number): Promise<Answer> {
    const answer = await this.page.request.fetch(`/api/v1${path}`, {
      method,
      data,
      headers: {
        "X-CSRF-Token": this.csrf,
        ...(method === "POST" ? { "Idempotency-Key": crypto.randomUUID() } : {}),
      },
    });
    const text = await answer.text();
    if (status) expect(answer.status(), text).toBe(status);
    else expect(answer.ok(), `${method} ${path}: ${text}`).toBe(true);
    const body = text ? JSON.parse(text) : {};
    if (body.csrf_token) this.csrf = body.csrf_token;
    return body;
  }

  get at() {
    return `/spaces/${this.space}`;
  }

  async opens(place: string) {
    await this.page.goto(`/#/space/${this.space}/${place}`);
    await expect(this.page.getByRole("heading", { level: 1 })).toBeVisible();
  }

  async press(name: string | RegExp) {
    await this.page.getByRole("button", { name, exact: typeof name === "string" }).click();
  }

  async skill(name: string): Promise<string> {
    const { items } = await this.api("GET", `${this.at}/skills?limit=100`);
    return items.find((one: Answer) => one.name === name).id;
  }

  async has(name: string, direction: "teach" | "learn", study_together = false) {
    await this.api("POST", `${this.at}/me/skills`, {
      skill_id: await this.skill(name),
      direction,
      level: direction === "teach" ? 3 : 0,
      ...(direction === "learn" ? { target_level: 2, study_together } : {}),
    });
  }

  async isFree(start = "00:00", end = "24:00", time_zone = ZONE) {
    const slots = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start, end }));
    await this.api("PUT", `${this.at}/me/availability`, { time_zone, slots });
  }

  /** Ask for a time at a full hour, this many hours from now. Returns the request. */
  asks(other: Member, skill_id: string, hours: number, more: object = {}) {
    return this.api("POST", `${this.at}/requests`, {
      to: other.membership,
      skill_id,
      starts_at: inHours(hours),
      minutes: 60,
      ...more,
    });
  }
}

const SHOW_NOTHING = {
  languages: false,
  country: false,
  city: false,
  institution: false,
  department: false,
};
const inHours = (hours: number) =>
  new Date(Math.ceil(Date.now() / 3_600_000 + hours) * 3_600_000).toISOString();

type Fixtures = {
  /** The first one makes the space, and the others are in it. */
  people: (...names: string[]) => Promise<Member[]>;
  guest: (scenario: string) => Promise<Member>;
};

async function enters(browser: Browser, faults: string[], name: string) {
  const person = await newBrowser(browser, faults, name);
  return { member: new Member(person.page, name), email: person.email };
}

const test = base.extend<Fixtures>({
  people: async ({ browser }, use) => {
    const faults: string[] = [];
    const made: Member[] = [];
    await use(async (...names) => {
      let code = "";
      for (const name of names) {
        const { member, email } = await enters(browser, faults, name);
        await member.api("POST", "/auth/register", {
          display_name: name,
          email,
          password: PASSWORD,
          time_zone: ZONE,
        });
        const space = code
          ? await member.api("POST", "/invites/accept", { code })
          : await member.api("POST", "/spaces", { name: "Robotics Club" });
        member.space = space.id;
        member.membership = space.my_membership_id;
        code ||= (await member.api("POST", `${member.at}/invites`, { max_uses: 20 })).code;
        made.push(member);
      }
      return made;
    });
    for (const one of made) await one.page.context().close();
    expect(faults).toEqual([]);
  },
  guest: async ({ browser }, use) => {
    const faults: string[] = [];
    const made: Member[] = [];
    await use(async (scenario) => {
      const { member } = await enters(browser, faults, "Guest");
      const profile = await member.api(
        "GET",
        `/demo/profile?scenario=${scenario}&variant=0&time_zone=${ZONE}`,
      );
      member.space = (await member.api("POST", "/auth/guest", profile)).space_id;
      made.push(member);
      return member;
    });
    for (const one of made) await one.page.context().close();
    expect(faults).toEqual([]);
  },
});

/** Nothing serious for people who use a keyboard or a screen reader, and no sideways scrolling. */
async function fine(page: Page, where: string, sizes = [1366, 390, 360]) {
  const before = page.viewportSize();
  for (const width of sizes) {
    await page.setViewportSize({ width, height: width > 720 ? 768 : 844 });
    await expect(page.locator(".ui-skeleton")).toHaveCount(0);
    await settled(page);
    // The navigation changes its form a moment after the width.
    await expect(() => noSidewaysScrolling(page)).toPass({ timeout: 3000 });
    const folder = process.env.PEERLOOM_PICTURES;
    if (folder) await page.screenshot({ path: `${folder}/${where}-${width}.png` });
    const { violations } = await new AxeBuilder({ page }).analyze();
    const found = violations
      .filter((one) => ["serious", "critical"].includes(one.impact ?? ""))
      .map((one) => `${one.id}: ${one.nodes.map((node) => node.html.slice(0, 160)).join(" | ")}`);
    expect(found, `${where} at ${width}`).toEqual([]);
  }
  if (!before) return;
  await page.setViewportSize(before);
  // The page changes its form a moment after the width. Until then it still has what only a phone
  // shows, such as the bar at the bottom and a second button to ask.
  if (before.width >= 720) await expect(page.locator(".app-dock")).toHaveCount(0);
}

test("a session, from asking with one press to what was learned", async ({ people, later }) => {
  test.slow(); // It looks at every state on the way.
  const [olu, mina] = (await people("Olu", "Mina")) as [Member, Member];
  await olu.has("Python", "teach");
  await mina.has("Python", "learn");
  await olu.isFree();
  await mina.isFree();

  // A shared time is chosen already.
  await mina.opens(`ask/${olu.membership}`);
  await expect(mina.page.getByRole("heading", { level: 1 })).toHaveText("Learn Python with Olu");
  await fine(mina.page, "ask");
  await mina.page.getByLabel("Message to Olu").fill("I would like to write my first loop.");
  await mina.press("Ask Olu");
  await expect(mina.page.getByRole("heading", { name: "Olu has your request" })).toBeVisible();
  await expect(mina.page.getByText("Nothing is booked yet.")).toBeVisible();
  await fine(mina.page, "asked");

  // What waits comes first, and is accepted there.
  await olu.opens("sessions");
  await expect(
    olu.page.getByRole("heading", { name: "Mina would like you to teach Python" }),
  ).toBeVisible();
  await expect(olu.page.getByText("I would like to write my first loop.")).toBeVisible();
  await fine(olu.page, "sessions-waiting");
  await olu.press("Accept");
  await expect(olu.page.getByRole("heading", { level: 1 })).toHaveText("Teach Mina Python");
  const id = /sessions\/([0-9a-f-]+)/.exec(olu.page.url())?.[1];
  await fine(olu.page, "session-no-link");

  // Only the teacher can add a link. In a community any https address will do, and it is named.
  await mina.opens(`sessions/${id}`);
  await expect(mina.page.getByText(/Only Olu can add one\.$/)).toBeVisible();
  await olu.page.getByRole("button", { name: "Use a link of your own" }).click();
  await olu.page.getByLabel("Link to the call").fill("http://calls.example.com/room");
  await olu.press("Save the link");
  await expect(olu.page.getByText("Use a full link that begins with https://")).toBeVisible();
  await olu.page.getByLabel("Link to the call").fill("https://calls.example.com/room");
  await olu.press("Save the link");
  const join = olu.page.getByRole("link", { name: /^Join the call/ });
  await expect(join).toHaveAttribute("href", "https://calls.example.com/room");
  await expect(olu.page.getByText("On calls.example.com")).toBeVisible();
  await olu.page.getByText("Change or remove the link").click();
  await olu.page.locator("#call").getByRole("button", { name: "Remove" }).click();
  await olu.press("Make a Jitsi room");
  await expect(join).toHaveAttribute("href", /^https:\/\/meet\.jit\.si\/Peerloom-[0-9a-f]{32}$/);

  // Both write the agenda at the same time. Nothing is lost without a word.
  await mina.page.reload();
  await olu.page.getByLabel("Agenda").fill("Variables, then loops");
  await mina.page.getByLabel("Agenda").fill("Loops first");
  await olu.press("Save for everyone");
  await expect(olu.page.getByText("Saved for everyone in this session.")).toBeVisible();
  await mina.press("Save for everyone");
  await expect(mina.page.getByText("Someone changed this session while you were")).toBeVisible();
  await expect(mina.page.getByText("Agenda there now: Variables, then loops")).toBeVisible();
  await fine(mina.page, "session-conflict");
  await mina.press("Save mine instead");
  await expect(mina.page.getByLabel("Agenda")).toHaveValue("Loops first");
  await expect(mina.page.getByRole("button", { name: "Save mine instead" })).toHaveCount(0);
  await fine(mina.page, "session-agreed");
  await mina.opens("sessions");
  await fine(mina.page, "sessions-next");

  // Afterwards.
  await later(24 * 8);
  await mina.opens("sessions");
  await expect(
    mina.page.getByRole("heading", { name: "Did Python with Olu take place?" }),
  ).toBeVisible();
  await mina.page.getByRole("link", { name: "Answer" }).click();
  await fine(mina.page, "session-over");
  await mina.page.getByRole("radio", { name: /^Yes/ }).check({ force: true });
  await mina.page.getByLabel("Your level in Python now").selectOption("1");
  await mina.page.getByLabel(/^Private note/).fill("Loops are clear now.");
  await fine(mina.page, "session-answer");
  await mina.press("Save my answer");
  await expect(mina.page.getByText(/^Now Olu can answer/)).toBeVisible();
  await fine(mina.page, "session-one-answer");
  await olu.opens(`sessions/${id}`);
  await expect(olu.page.getByText("Loops are clear now.")).toHaveCount(0);
  await olu.page.getByRole("radio", { name: /^Yes/ }).check({ force: true });
  await expect(olu.page.getByLabel(/^Your level/)).toHaveCount(0);
  await olu.press("Save my answer");
  await expect(olu.page.getByText("Completed", { exact: true })).toBeVisible();
  await expect(olu.page.getByText(/^You earned \d+ XP\.$/)).toBeVisible();
  await fine(olu.page, "session-took-place");
  const skills = await mina.api("GET", `${mina.at}/me/skills`);
  expect(skills.items[0].level).toBe(1);
});

test("one word for each state, in the list, in the week and on its own page", async ({
  people,
  later,
}) => {
  const [olu, mina] = (await people("Olu", "Mina")) as [Member, Member];
  await olu.has("Python", "teach");
  await mina.has("Python", "learn");
  await olu.isFree();
  await mina.isFree();
  const asked = await mina.asks(olu, await mina.skill("Python"), 30);
  const { page } = mina;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date(asked.starts_at));
  const inList = async (show: string, word: string) => {
    await mina.opens(`sessions?show=${show}`);
    await page.reload();
    await expect(page.locator("main .ui-badge", { hasText: word })).toHaveText(word);
  };
  const inWeek = async (label: RegExp) => {
    await mina.opens(`sessions?view=week&week=${day}`);
    const block = page.getByRole("region", { name: "Week" }).getByRole("link", { name: label });
    await expect(block.first()).toBeVisible();
    await expect(block.first()).toContainText("Python");
    await expect(block.first()).toContainText("Olu");
  };

  await inList("requests", "Requested");
  await inWeek(/^Python with Olu, requested, waits for an answer/);
  const { id } = await olu.api("POST", `${olu.at}/requests/${asked.id}/accept`);
  await inList("coming", "Agreed");
  await inWeek(/^Learn Python with Olu, Agreed\./);
  await mina.opens(`sessions/${id}`);
  await expect(page.locator(".stage-state .ui-badge")).toHaveText("Agreed");

  await later(48);
  await inList("coming", "Awaiting confirmation");
  await inWeek(/^Learn Python with Olu, Awaiting confirmation\./);
  await mina.opens(`sessions/${id}`);
  await expect(page.locator(".stage-state")).toContainText("Waiting for your answer");
  for (const one of [mina, olu])
    await one.api("POST", `${one.at}/sessions/${id}/reflections`, { happened: true });
  await inList("past", "Completed");
  await inWeek(/^Learn Python with Olu, Completed\./);
  await mina.opens(`sessions/${id}`);
  await expect(page.locator(".stage-state .ui-badge")).toHaveText("Completed");
});

test("another time, declining and withdrawing", async ({ people }) => {
  const [olu, mina] = (await people("Olu", "Mina")) as [Member, Member];
  await olu.has("Python", "teach");
  await mina.has("Python", "learn");
  await olu.isFree();
  await mina.isFree();
  const python = await mina.skill("Python");
  await mina.asks(olu, python, 30);

  await olu.opens("sessions?show=requests");
  await olu.press("Suggest another time");
  const dialog = olu.page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Suggest this time" })).toBeVisible();
  await fine(olu.page, "counter");
  await dialog.getByRole("button", { name: "Suggest this time" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    olu.page.getByRole("heading", { name: "You suggested another time to teach Mina Python" }),
  ).toBeVisible();

  await mina.opens("sessions?show=requests");
  await expect(
    mina.page.getByRole("heading", { name: "Olu suggests another time to teach you Python" }),
  ).toBeVisible();
  await mina.press("Decline");
  await expect(mina.page.getByText("Nobody is waiting for your answer.")).toBeVisible();

  await mina.asks(olu, python, 54);
  await mina.page.reload();
  await fine(mina.page, "requests-sent");
  await mina.press("Withdraw");
  await expect(mina.page.getByText("Withdrawn", { exact: true })).toBeVisible();
  await fine(mina.page, "requests-earlier");
});

test("a cancelled session, and another way to learn the same", async ({ people }) => {
  const [olu, mina, ravi] = (await people("Olu", "Mina", "Ravi")) as [Member, Member, Member];
  for (const teacher of [olu, ravi]) {
    await teacher.has("Python", "teach");
    await teacher.isFree();
  }
  await mina.has("Python", "learn");
  await mina.isFree();
  const python = await mina.skill("Python");
  const asked = await mina.asks(olu, python, 30);
  const session = await olu.api("POST", `${olu.at}/requests/${asked.id}/accept`);

  await olu.opens(`sessions/${session.id}`);
  await olu.page.getByRole("radio", { name: "3" }).click();
  await expect(olu.page.getByText("3 seats now.")).toBeVisible();
  await olu.opens("sessions");
  await expect(olu.page.getByRole("heading", { name: "2 free seats in Python" })).toBeVisible();
  await fine(olu.page, "sessions-seats");
  await olu.opens(`sessions/${session.id}`);
  await olu.press("Cancel this session");
  await expect(olu.page.getByText("This affects Mina.", { exact: false })).toBeVisible();
  await fine(olu.page, "session-cancel");
  await olu.press("Cancel the session");
  await expect(olu.page.getByText("Cancelled", { exact: true })).toBeVisible();

  await mina.opens("sessions");
  await expect(mina.page.getByRole("heading", { name: "Python with Olu was cancelled" })).toBeVisible();
  await mina.page.getByRole("link", { name: "See what else fits" }).click();
  await expect(
    mina.page.getByRole("heading", { name: "Other ways to learn Python" }),
  ).toBeVisible();
  await fine(mina.page, "session-cancelled");
  await mina.page.getByRole("link", { name: "Ask Ravi" }).click();
  await mina.press("Ask Ravi");
  await expect(mina.page.getByRole("heading", { name: "Ravi has your request" })).toBeVisible();
});

test("learning together, where both can say what they know now", async ({ people, later }) => {
  const [olu, mina] = (await people("Olu", "Mina")) as [Member, Member];
  for (const one of [olu, mina]) {
    await one.has("Python", "learn", true);
    await one.isFree();
  }
  await mina.opens(`ask/${olu.membership}?kind=together`);
  await expect(mina.page.getByRole("heading", { level: 1 })).toHaveText(
    "Learn Python together with Olu",
  );
  await mina.press("Ask Olu");
  await olu.opens("sessions");
  await olu.press("Accept");
  await expect(olu.page.getByText("Learns, this is you")).toBeVisible();
  await expect(olu.page.getByText("Teaches")).toHaveCount(0);
  await expect(olu.page.getByRole("heading", { name: "Seats" })).toHaveCount(0);
  const id = /sessions\/([0-9a-f-]+)/.exec(olu.page.url())?.[1];
  await later(24 * 8);
  for (const one of [olu, mina]) {
    await one.opens(`sessions/${id}`);
    await one.page.getByRole("radio", { name: /^Yes/ }).check({ force: true });
    await one.page.getByLabel("Your level in Python now").selectOption("1");
    await one.press("Save my answer");
    await expect(one.page.getByRole("button", { name: "Save my answer" })).toHaveCount(0);
  }
  await expect(mina.page.getByText("Completed", { exact: true })).toBeVisible();
});

test("asking with the keyboard alone", async ({ people }) => {
  const [olu, mina] = (await people("Olu", "Mina")) as [Member, Member];
  await olu.has("Python", "teach");
  await mina.has("Python", "learn");
  await olu.isFree("08:00", "20:00");
  await mina.isFree("08:00", "20:00");
  await mina.opens(`ask/${olu.membership}`);
  const { page } = mina;
  /** Go on with Tab until this has the focus, which can be seen. */
  const reach = async (name: string | Locator, role: "button" | "radio" | "link" = "button") => {
    const target = typeof name === "string" ? page.getByRole(role, { name, exact: true }) : name;
    await expect(target).toBeVisible();
    for (let i = 0; i < 80; i++) {
      if (await target.evaluate((one) => one === document.activeElement)) {
        const seen = await target.evaluate((one) => {
          const { outlineStyle, boxShadow } = getComputedStyle(one);
          return outlineStyle !== "none" || boxShadow !== "none";
        });
        expect(seen, `${name} shows the focus`).toBe(true);
        return;
      }
      await page.keyboard.press("Tab");
    }
    throw new Error(`${name} cannot be reached with Tab`);
  };
  await reach("Month", "radio");
  await page.keyboard.press("ArrowRight");
  // The focus moves a moment after the key.
  await expect(page.getByRole("radio", { name: "Week", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".pick-week")).toBeVisible();
  const block = page.locator(".pick-week button[aria-pressed=false]").first();
  const label = (await block.textContent()) ?? "";
  await reach(page.locator(".pick-week button", { hasText: label }));
  await page.keyboard.press("Enter");
  await expect(page.locator(".pick-week button[aria-pressed=true]")).toHaveText(label);
  await reach("Ask Olu");
  await page.keyboard.press("Enter");
  // The answer has the focus, so that it is read out.
  await expect(page.getByRole("heading", { name: "Olu has your request" })).toBeFocused();
  await reach("See your requests", "link");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "You asked Olu to teach you Python" })).toBeVisible();
  await reach("Withdraw");
  await page.keyboard.press("Space");
  await expect(page.getByText("Withdrawn", { exact: true })).toBeVisible();
});

test("two clocks, a refusal, and a server that fails", async ({ people }) => {
  const long = "Aleksandra-Konstantina Papadopoulou-Wojciechowska";
  const [olu, mina] = (await people(long, "Mina")) as [Member, Member];
  await olu.api("PATCH", "/me", { time_zone: "America/Toronto" });
  await olu.api("PUT", "/me/learner-profile", { country_code: "CA" });
  await olu.has("Python", "teach");
  await mina.has("Python", "learn");
  await mina.opens(`ask/${olu.membership}`);
  await expect(mina.page.getByText(/^No shared free time is known/)).toBeVisible();
  await fine(mina.page, "ask-no-shared-time");

  // Asked in another window already.
  const python = await mina.skill("Python");
  await mina.asks(olu, python, 30);
  await mina.press(/^Ask Aleksandra-Konstantina$/);
  await expect(mina.page.locator(".ask-refused")).toContainText(
    "See your request",
  );
  await fine(mina.page, "ask-refused");

  await mina.opens("sessions?show=requests");
  await expect(mina.page.getByText(/^For Aleksandra-Konstantina, Toronto/)).toBeVisible();
  await fine(mina.page, "requests-long-name");

  await mina.page.route("**/api/v1/spaces/*/sessions?*", (route) =>
    route.fulfill({ status: 500, json: { code: "server_error", title: "Something went wrong" } }),
  );
  await mina.opens("sessions?show=past");
  await mina.page.reload(); // What was read before is still there without it.
  await expect(mina.page.getByRole("button", { name: "Try again" })).toBeVisible();
  await fine(mina.page, "sessions-failed");
  await mina.page.unrouteAll();
  await mina.press("Try again");
  await expect(mina.page.getByRole("heading", { name: "Nothing is past yet" })).toBeVisible();
  await mina.opens("sessions");
  await mina.page.reload();
  await expect(mina.page.getByRole("heading", { name: "No session is planned" })).toBeVisible();
  await fine(mina.page, "sessions-empty");
  await mina.page.goto(`/#/space/${mina.space}/sessions/${crypto.randomUUID()}`);
  await expect(mina.page.getByRole("link", { name: "Sessions", exact: true }).last()).toBeVisible();
  await fine(mina.page, "session-missing");
});

test("a guest lets the invented person answer", async ({ guest }) => {
  const me = await guest("beginner");
  const { items } = await me.api("GET", `${me.at}/sessions?when=past`);
  const open = items.find((one: Answer) => one.status === "confirmed");
  await me.opens("sessions");
  await fine(me.page, "guest-sessions");
  await me.page.getByRole("radio", { name: "Week" }).click();
  await expect(me.page.getByRole("region", { name: "Week" })).toBeVisible();
  await fine(me.page, "guest-week");
  await me.opens("sessions?show=past");
  await fine(me.page, "guest-past");
  await me.opens(`sessions/${open.id}`);
  await me.page.getByRole("radio", { name: /^Yes/ }).check({ force: true });
  await me.press("Save my answer");
  const demo = me.page.getByRole("button", { name: /^Demo: let .+ answer$/ });
  const done = me.page.getByText("Completed", { exact: true });
  await expect(demo.or(done)).toBeVisible();
  if (await demo.isVisible()) await demo.click();
  await expect(done).toBeVisible();
  await fine(me.page, "guest-took-place");

  // The first person who can be asked.
  const { items: found } = await me.api("GET", `${me.at}/suggestions?relationship=any&limit=100`);
  const best = found.find((one: Answer) => one.relationship !== "swap") ?? found[0];
  await me.opens(`ask/${best.person.id}`);
  await me.press(new RegExp(`^(Ask|Propose) `));
  await expect(me.page.getByText("Nothing is booked yet.")).toBeVisible();
  await me.press(/^Demo: let .+ answer$/);
  await expect(me.page.getByRole("heading", { name: /(is|are) booked$/ })).toBeVisible();
  await fine(me.page, "guest-booked");
});

test("one half of a swap is cancelled, and the other is kept", async ({ people }) => {
  const [olu, mina] = (await people("Olu", "Mina")) as [Member, Member];
  await olu.has("Python", "teach");
  await olu.has("SQL", "learn");
  await mina.has("SQL", "teach");
  await mina.has("Python", "learn");
  await olu.isFree();
  await mina.isFree();
  await mina.opens(`ask/${olu.membership}?kind=swap`);
  await fine(mina.page, "ask-swap");
  await mina.press("Propose this swap");
  await expect(mina.page.getByRole("heading", { name: "Your swap is with Olu" })).toBeVisible();
  await olu.opens("sessions");
  // A swap has one answer, and no other time.
  await expect(olu.page.getByRole("button", { name: "Suggest another time" })).toHaveCount(0);
  await fine(olu.page, "sessions-swap");
  await olu.press("Accept");
  await expect(olu.page.getByRole("heading", { name: "Teach Mina Python" })).toBeVisible();

  const { items } = await olu.api("GET", `${olu.at}/sessions?when=upcoming`);
  const mine = items.find((one: Answer) => one.skill.name === "SQL");
  await olu.opens(`sessions/${mine.id}`);
  await olu.press("Cancel this session");
  await expect(olu.page.getByText(/^The other half of your swap is not cancelled/)).toBeVisible();
  await olu.press("Cancel the session");
  // Olu gave up the only seat, so that session is not theirs to open any more.
  await expect(olu.page.getByRole("heading", { level: 1 })).toHaveText("Sessions");
  await olu.page.getByRole("link", { name: "Decide" }).click();
  await fine(olu.page, "session-decide");
  await olu.press("Yes, keep it");
  await expect(olu.page.getByText("Agreed", { exact: true })).toBeVisible();
});

test("a guest in a private pair, with another clock", async ({ guest }) => {
  const me = await guest("international");
  const [other] = (await me.api("GET", "/discover?scope=worldwide")).items;
  const contact = await me.api("POST", "/contacts", {
    to: other.person.id,
    skill_id: other.wanted.id,
    kind: "learn_from",
  });
  await me.api("POST", "/demo/answer", { what: "contact", id: contact.id });
  me.space = (await me.api("GET", "/pairs")).items[0].space_id;
  await me.opens("sessions");
  await me.page.getByRole("link", { name: /^Agree a time with/ }).click();
  await fine(me.page, "pair-ask");
  await me.press(/^Ask /);
  await me.press(/^Demo: let .+ answer$/);
  await me.page.getByRole("link", { name: "Open the session" }).click();
  await expect(me.page.getByText("Agreed", { exact: true })).toBeVisible();
  await expect(me.page.getByRole("heading", { name: "Seats" })).toHaveCount(0);
  await fine(me.page, "pair-session");
});

test("what can still be read when the other person has left a pair", async ({ people, later }) => {
  const [olu, mina] = (await people("Olu", "Mina")) as [Member, Member];
  const python = await mina.skill("Python");
  for (const [one, direction] of [
    [olu, "teach"],
    [mina, "learn"],
  ] as const) {
    const level = direction === "teach" ? { level: 3 } : { level: 0, target_level: 2 };
    await one.api("PUT", "/me/discovery", {
      public_name: one.name,
      show: SHOW_NOTHING,
      usual_times: [],
      skills: [{ skill_id: python, direction, ...level }],
    });
  }
  await later(25); // New accounts wait a day before they can ask strangers.
  const found = (await mina.api("GET", "/discover?scope=worldwide")).items.find(
    (one: Answer) => one.person.display_name === "Olu",
  );
  const contact = await mina.api("POST", "/contacts", {
    to: found.person.id,
    skill_id: python,
    kind: "learn_from",
  });
  await olu.api("POST", `/contacts/${contact.id}/accept`);
  for (const one of [olu, mina]) {
    const [pair] = (await one.api("GET", "/pairs")).items;
    one.space = pair.space_id;
    one.membership = pair.my_membership_id;
  }
  const asked = await mina.asks(olu, python, 27);
  const session = await olu.api("POST", `${olu.at}/requests/${asked.id}/accept`);
  await later(24 * 3);
  for (const one of [olu, mina])
    await one.api("POST", `${one.at}/sessions/${session.id}/reflections`, { happened: true });
  await olu.api("DELETE", `${olu.at}/members/${olu.membership}`);
  await mina.opens("sessions?show=past");
  await expect(mina.page.getByText("This pair has ended", { exact: true })).toBeVisible();
  await fine(mina.page, "pair-ended-sessions");
  await mina.page.getByRole("link", { name: /Learn Python with Olu/ }).click();
  await expect(mina.page.getByText(/^This pair has ended, so/)).toBeVisible();
  await expect(mina.page.getByText("What you worked on")).toBeVisible();
  await expect(mina.page.getByRole("textbox")).toHaveCount(0);
  await fine(mina.page, "pair-ended-session");
});
