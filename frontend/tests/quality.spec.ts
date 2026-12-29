// What Phase 5 promises beyond the journeys. The numbers are its acceptance criteria.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  expect,
  inDays,
  newBrowser,
  noSidewaysScrolling,
  type Person,
  test,
  together,
} from "./people";

/** No serious or critical fault, and every text has enough contrast (5.4 and 5.5). */
async function accessible(page: Page, where: string) {
  await expect(page.getByText("Loading…")).toHaveCount(0);
  // Let what has just appeared finish appearing, because half-seen text has less contrast.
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
}

const SIZES = [
  { width: 1534, height: 729 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
];

for (const { width, height } of SIZES)
  test(`5.4 every page of the sample is accessible at ${width} by ${height}`, async ({
    browser,
  }) => {
    const faults: string[] = [];
    const phone = width < 700;
    const options = { viewport: { width, height }, isMobile: phone, hasTouch: phone };
    const visitor = await newBrowser(browser, faults, "Visitor", options);
    const { page } = visitor;
    const look = async (where: string) => {
      await accessible(page, where);
      await noSidewaysScrolling(page);
    };
    await page.goto("/");
    await look("landing");
    await page.getByRole("button", { name: /^Ben/ }).click();
    await expect(page.getByText("They could swap.")).toBeVisible();
    await look("landing, a person chosen");
    for (const path of ["how-it-works", "sign-in", "register"]) {
      await page.goto(`/#/${path}`);
      await look(path);
    }
    await visitor.press("Or as an organiser");
    await page.waitForURL(/space/);
    const base = page.url();
    for (const path of [
      "",
      "find",
      "connections",
      "requests",
      "sessions",
      "profile",
      "people",
      "organise",
      "no-such-page",
      "sessions/no-such-session",
    ]) {
      await page.goto(`${base}/${path}`);
      await look(path || "home");
    }
    await page.goto(`${base}/connections`);
    await visitor.press(phone ? "Picture" : "List");
    await look("connections, the other view");
    await page.goto(`${base}/people`);
    await page.getByRole("link", { name: "Ben" }).click();
    await look("person");
    await visitor.press("Remove Ben");
    await expect(page.locator("dialog[open] .btn.danger")).toBeEnabled();
    await look("a question before removing");
    await page.keyboard.press("Escape");
    await page.goto(`${base}/find`);
    await page.getByRole("button", { name: /^Ask / }).first().click();
    await look("asking");
    if (phone) {
      await visitor.press("Me");
      await look("menu");
      await page.keyboard.press("Escape");
      // Everything that is pressed is large enough for a finger.
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".btn, .ui-button, .app-dock > *, input, select")]
          .filter((one) => one.offsetHeight && one.offsetHeight < 44 && !one.matches(".skip"))
          .map((one) => `${one.textContent} ${one.offsetHeight}`),
      );
      expect(small).toEqual([]);
    }
    for (const path of ["", "account"]) {
      await page.goto(`/#/${path}`);
      await look(path || "spaces");
    }
    expect(faults).toEqual([]);
    await page.context().close();
  });

test("5.4 sessions and requests in every state are accessible", async ({ register, later }) => {
  // Three journeys in one, so that each state is seen by someone.
  const asha = await register("Asha");
  const mina = await register("Mina");
  await together([asha, mina]);
  await accessible(mina.page, "a new member");
  await asha.teaches("SQL");
  await mina.wants("SQL");
  await mina.isFree("Tuesday", "18:30", "21:00");
  await accessible(mina.page, "skills and time");
  await mina.asksFor("SQL", asha, inDays(1, "18:00"));
  await accessible(mina.page, "sent request");
  await asha.go("Requests");
  await asha.press("Suggest another time");
  await accessible(asha.page, "request to answer");
  await asha.press("Accept");
  await asha.opensSession("Teach SQL with Mina");
  await accessible(asha.page, "agreed session");
  await mina.asksFor("SQL", asha, inDays(3, "18:00"));
  await asha.accepts("SQL with Mina");
  await asha.page.getByRole("link", { name: "Teach SQL with Mina" }).last().click();
  await asha.press("Cancel this session");
  await expect(asha.page.locator("dialog[open] .btn.danger")).toBeEnabled();
  await accessible(asha.page, "a question before cancelling");
  await asha.press("Cancel SQL");
  await expect(asha.page.getByText("Cancelled", { exact: true })).toBeVisible();
  await accessible(asha.page, "cancelled session");
  await later(2 * 24);
  await mina.go("Home");
  await expect(mina.page.getByRole("heading", { level: 1 })).toHaveText(
    "Did SQL with Asha take place?",
  );
  await accessible(mina.page, "home, something to confirm");
  await mina.page.getByRole("link", { name: "Say what happened" }).click();
  await accessible(mina.page, "what happened");
  await mina.saysItTookPlace();
  await asha.go("Sessions");
  await asha.page.getByRole("link", { name: "Teach SQL with Mina" }).first().click();
  await asha.saysItTookPlace();
  await expect(asha.page.getByText("Took place", { exact: true })).toBeVisible();
  await accessible(asha.page, "completed session");
  await asha.go("Connections");
  await asha.press("People I have had a session with");
  await expect(asha.page.getByRole("link", { name: "You taught SQL to Mina" })).toBeVisible();
  await accessible(asha.page, "completed connections");
  await asha.go("Account");
  await accessible(asha.page, "account");
});

/** Reach something with Tab alone, and press Enter or type there. */
async function tabTo(page: Page, name: string | RegExp) {
  for (let n = 0; n < 150; n++) {
    await page.keyboard.press("Tab");
    const here = page.locator(":focus");
    // After the last element the focus is on the browser itself, and then starts again.
    if (!(await here.count())) continue;
    const said = await here.evaluate((one) => {
      const labels = (one as HTMLInputElement).labels;
      return (
        one.getAttribute("aria-label") ??
        (labels?.length ? [...labels].map((l) => l.textContent).join(" ") : one.textContent) ??
        ""
      ).trim();
    });
    if (typeof name === "string" ? said.startsWith(name) : name.test(said)) {
      // The focus can be seen.
      const outline = await here.evaluate((one) => getComputedStyle(one).outlineStyle);
      expect(outline, `focus on ${said}`).not.toBe("none");
      return here;
    }
  }
  throw new Error(`Tab never reached ${name}`);
}

test("5.3 from a request to a completed session, with a keyboard only", async ({
  register,
  later,
}) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  await together([asha, mina]);
  await asha.teaches("SQL");
  await mina.wants("SQL");
  const enter = async (person: Person, name: string | RegExp) => {
    await tabTo(person.page, name);
    await person.page.keyboard.press("Enter");
  };
  const { page } = mina;
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // The week can be painted with the arrow keys.
  await enter(mina, /, menu$/);
  await expect(page.getByRole("menuitem", { name: "Profile" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("grid")).toBeVisible();
  await tabTo(page, "Monday 18:00");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Tuesday 18:00 to 19:30")).toBeVisible();

  // The connections, as a list.
  await page.reload();
  await expect(page.getByRole("grid")).toBeVisible();
  await enter(mina, "Connections");
  await expect(page.getByRole("button", { name: "List" })).toBeVisible();
  await enter(mina, "List");
  await expect(page.getByText("Asha teaches SQL")).toBeVisible();
  await enter(mina, "Asha");
  await expect(page.getByRole("heading", { name: "Asha", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask Asha to teach me SQL" })).toBeVisible();
  await enter(mina, "Ask Asha to teach me SQL");
  // A date field is filled as a screen reader or a script does it. Its own keys differ by browser.
  await (await tabTo(page, "When to learn SQL")).fill(inDays(1, "18:00"));
  await enter(mina, "Send request to Asha");
  await expect(mina.request("SQL with Asha", "waiting")).toBeVisible();

  await asha.page.reload();
  await expect(asha.page.getByRole("heading", { level: 1 })).toBeVisible();
  await enter(asha, "Home");
  await expect(asha.page.getByRole("button", { name: "Accept" })).toBeVisible();
  await enter(asha, "Accept");
  await expect(asha.page.getByText("Session agreed.")).toBeVisible();
  await later(2 * 24);
  for (const person of [mina, asha]) {
    await expect(person.page.getByRole("heading", { level: 1 })).toBeVisible();
    await enter(person, "Home");
    await expect(person.page.getByRole("link", { name: "Say what happened" })).toBeVisible();
    await enter(person, "Say what happened");
    await expect(person.page.getByRole("radio").first()).toBeVisible();
    await tabTo(person.page, "Yes, it took place");
    await person.page.keyboard.press("Space");
    await enter(person, "Save my answer");
    await expect(person.page.getByText("You said that it took place")).toBeVisible();
  }
  await expect(asha.page.getByText("Took place", { exact: true })).toBeVisible();
});

test("5.1 loading, failure and recovery", async ({ browser }) => {
  // The browser reports each blocked request by itself, so only page errors are counted.
  const faults: string[] = [];
  const visitor = await newBrowser(browser, faults, "Visitor");
  const { page } = visitor;
  await page.goto("/");
  await visitor.press("Enter the sample space as a member");
  await page.waitForURL(/space/);
  const base = page.url();

  // While it loads, the page says so.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/suggestions**", async (route) => {
    await held;
    await route.continue();
  });
  await visitor.go("Find people");
  await expect(page.getByText("Loading…").first()).toBeAttached();
  release();
  await expect(visitor.suggestion("Ben")).toBeVisible();
  await page.unroute("**/suggestions**");

  for (const [tab, part] of [
    ["Find people", "suggestions"],
    ["Connections", "graph"],
    ["Requests", "requests"],
    ["Sessions", "sessions"],
    ["My skills and time", "availability"],
    ["People", "members"],
    ["Home", "sessions"],
  ] as const) {
    const pattern = new RegExp(`/api/v1/.*/${part}(\\?|$)`);
    await page.route(pattern, (route) => route.abort());
    // Leave the page first, so that it is read afresh.
    await page.goto(`${base}/no-such-page`);
    await visitor.go(tab);
    const alert = page.getByRole("alert").filter({ hasText: "The server cannot be reached" });
    await expect(alert.first(), tab).toBeVisible();
    await page.unroute(pattern);
    // Two parts can read the same thing. Trying one of them again brings back both.
    await page.getByRole("button", { name: "Try again" }).first().click();
    const again = page.getByRole("button", { name: "Try again" }).first();
    if (await again.isVisible({ timeout: 0 })) await again.click({ timeout: 2000 }).catch(() => {});
    await expect(page.getByRole("alert"), tab).toHaveCount(0);
  }

  // A form keeps what was written when it could not be sent.
  await visitor.go("Find people");
  await visitor.press("Ask Ben to teach me Figma");
  await page.getByLabel("Message (optional)").fill("Could we look at components?");
  await page.route("**/requests", (route) => route.abort());
  await visitor.press("Send request to Ben");
  await expect(page.getByRole("alert")).toHaveText("The server cannot be reached. Try again.");
  await expect(page.getByLabel("Message (optional)")).toHaveValue("Could we look at components?");
  await page.unroute("**/requests");
  await visitor.press("Send request to Ben");
  await expect(visitor.request("Figma with Ben", "waiting")).toBeVisible();
  await visitor.press("Withdraw");
  await expect(page.getByText("Request withdrawn.")).toBeVisible();
  expect(faults).toEqual([]);
  await page.context().close();
});

test("5.8 with reduced motion nothing moves, and nothing is missing", async ({ browser }) => {
  const read = async (reducedMotion: "reduce" | "no-preference") => {
    const visitor = await newBrowser(browser, [], "Visitor", { reducedMotion });
    const { page } = visitor;
    await page.goto("/");
    await expect(page.locator(".loom")).toBeVisible();
    const moving = await page.evaluate(() => document.getAnimations().length);
    const landing = await page.locator("main").innerText();
    await visitor.press("Enter the sample space as a member");
    await visitor.go("Connections");
    await expect(page.locator(".graph")).toBeVisible();
    const graph = await page.locator(".graph").innerHTML();
    await page.context().close();
    return { moving, landing, graph };
  };
  const still = await read("reduce");
  const usual = await read("no-preference");
  expect(still.moving).toBe(0);
  expect(usual.moving).toBeGreaterThan(0);
  expect(still.landing).toBe(usual.landing);
  expect(still.graph).toBe(usual.graph);
});

test("5.6 moving a graph with 60 people is smooth", async ({ browser }) => {
  const visitor = await newBrowser(browser, [], "Visitor");
  const { page } = visitor;
  // The sample links Asha to fewer people, so this one answer is made larger for the measurement.
  await page.route("**/graph?**", async (route) => {
    const answer = await route.fetch();
    const graph = await answer.json();
    const [first, second] = graph.skills;
    graph.people = Array.from({ length: 60 }, (_, n) => ({
      id: `person-${n}`,
      display_name: `Person ${n}`,
    }));
    graph.people_total = 60;
    graph.links = [
      ...graph.links.filter((link: { source: string }) => link.source === graph.me.id),
      ...graph.people.map((person: { id: string }, n: number) => ({
        kind: "teaches",
        source: person.id,
        target: (n % 2 ? first : second).id,
      })),
    ];
    graph.connections = [];
    await route.fulfill({ response: answer, json: graph });
  });
  await page.goto("/");
  await visitor.press("Enter the sample space as a member");
  await visitor.go("Connections");
  await expect(page.locator(".graph .person-text")).toHaveCount(61);
  await visitor.press("Enlarge");
  await visitor.press("Enlarge");
  const box = await page.locator(".graph").boundingBox();
  if (!box) throw new Error("There is no graph");
  await page.evaluate(() => {
    const times: number[] = [];
    let last = performance.now();
    const next = (now: number) => {
      times.push(now - last);
      last = now;
      requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
    Object.assign(window, { times });
  });
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const before = await page.locator(".movable").getAttribute("transform");
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  for (let n = 0; n < 180; n++)
    await page.mouse.move(middle.x + 150 * Math.sin(n / 14), middle.y + 110 * Math.cos(n / 14));
  await page.mouse.up();
  expect(await page.locator(".movable").getAttribute("transform")).not.toBe(before);
  const times = await page.evaluate(() => (window as unknown as { times: number[] }).times);
  const sorted = times.sort((a, b) => a - b);
  const slowest = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  console.log(`95% of ${sorted.length} frames took less than ${slowest.toFixed(1)} ms`);
  expect(sorted.length).toBeGreaterThan(60);
  expect(slowest).toBeLessThan(33);
  await page.context().close();
});

test("the longest names and texts stay inside the page", async ({ register, browser }) => {
  const long = "Wolfeschlegelsteinhausenbergerdorff-Vandermeersbergen the Unusually Long Name 80";
  const asha = await register(long.slice(0, 80));
  const mina = await register("Mina");
  await together([asha, mina], `${"Interdisciplinary".repeat(4)} Club`);
  await asha.teaches("SQL");
  await mina.wants("SQL");
  await mina.page.getByLabel("Goal", { exact: true }).fill("Pneumonoultramicroscopic".repeat(11));
  await mina.page.getByLabel("Skill for this goal").selectOption("SQL");
  await mina.press("Add goal");
  await mina.asksFor("SQL", asha, inDays(2, "18:00"));
  await asha.accepts("SQL with Mina");
  for (const size of [
    { width: 360, height: 800 },
    { width: 1366, height: 768 },
  ])
    for (const person of [asha, mina]) {
      await person.page.setViewportSize(size);
      for (const tab of ["Home", "Find people", "Requests", "Sessions", "Connections", "People"])
        await person.go(tab);
      await person.opensSession(person === asha ? "Teach SQL" : "Learn SQL");
      await expect(person.page.getByRole("button", { name: "Save plan" })).toBeVisible();
      await noSidewaysScrolling(person.page);
    }
  expect(browser.isConnected()).toBe(true);
});

test("the week, with a mouse and with a finger", async ({ browser }) => {
  for (const hasTouch of [false, true]) {
    const visitor = await newBrowser(browser, [], "Visitor", {
      hasTouch,
      viewport: { width: 390, height: 1400 },
    });
    const { page } = visitor;
    await page.goto("/");
    await visitor.press("Enter the sample space as a member");
    await visitor.go("My skills and time");
    const cell = (name: string) => page.getByRole("gridcell", { name, exact: true });
    await cell("Wednesday 12:00").scrollIntoViewIfNeeded();
    const stroke = async (from: string, to: string) => {
      if (hasTouch) {
        await cell(from).tap();
        await expect(page.getByText("Now choose the last half hour.")).toBeVisible();
        await cell(to).tap();
      } else {
        await cell(from).hover();
        await page.mouse.down();
        await cell(to).hover();
        await page.mouse.up();
      }
    };
    await stroke("Wednesday 12:00", "Wednesday 14:30");
    await expect(page.getByText("Wednesday 12:00 to 15:00")).toBeVisible();
    // The same movement over free time takes a part away again.
    await stroke("Wednesday 13:00", "Wednesday 13:30");
    await expect(page.getByText("Wednesday 12:00 to 13:00")).toBeVisible();
    await expect(page.getByText("Wednesday 14:00 to 15:00")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Wednesday 14:00 to 15:00")).toBeVisible();
    await visitor.press("Remove Wednesday 12:00");
    await visitor.press("Remove Wednesday 14:00");
    await expect(page.getByText(/^Wednesday 1/)).toHaveCount(0);
    await page.context().close();
  }
});

test("a link with an invite, for someone without an account", async ({ register, browser }) => {
  const asha = await register("Asha");
  await together([asha]);
  await asha.go("Organise");
  await asha.press("Create an invite");
  const code = await asha.page.locator("code").innerText();
  const guest = await newBrowser(browser, [], "Guest");
  const { page } = guest;
  await page.goto(`/#/join/${code}`);
  await guest.press("I need an account");
  await page.getByLabel("Name others will see").fill("Guest");
  await page.getByLabel("Email").fill(guest.email);
  await page.getByLabel("Password").fill("correct horse battery");
  await guest.press("Create account");
  await expect(page.getByLabel("Invite code")).toHaveValue(code);
  await guest.press("Join");
  await expect(page.getByRole("heading", { name: "Welcome to Robotics Club" })).toBeVisible();
  // A member is not offered the page for organisers, and cannot open it by its address.
  await page.goto(`${page.url()}/organise`);
  await expect(page.getByRole("button", { name: "Leave Robotics Club" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Organise" })).toHaveCount(0);
  await page.context().close();
});
