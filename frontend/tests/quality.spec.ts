// What Phase 5 promises beyond the journeys. The numbers are its acceptance criteria.
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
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
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
  await expect(page.locator(".ui-skeleton")).toHaveCount(0);
  // Let what has just appeared finish appearing, because half-seen text has less contrast.
  // A pointer on a message holds it. Without this, one that ends while the page is being checked
  // makes the others appear again, half-seen.
  const message = page.locator(".ui-toast").last();
  if (await message.count()) await message.hover({ timeout: 2000 }).catch(() => {});
  // Two frames first, because what was just added may not have begun to appear yet.
  await page.evaluate(async () => {
    for (let n = 0; n < 2; n++) await new Promise(requestAnimationFrame);
    await Promise.all(document.getAnimations().map((one) => one.finished.catch(() => {})));
  });
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const found = violations
    .filter((one) => ["serious", "critical"].includes(one.impact ?? ""))
    .map((one) => `${one.id}: ${one.nodes.map((node) => node.html.slice(0, 160)).join(" | ")}`);
  expect(found, where).toEqual([]);
  await page.mouse.move(0, 0);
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
    const ben = page.getByRole("button", { name: /\bBen$/ });
    await ben.click();
    await expect(ben).toHaveAttribute("aria-pressed", "true");
    await look("landing, a person chosen");
    for (const path of ["how-it-works", "sign-in", "register"]) {
      await page.goto(`/#/${path}`);
      await look(path);
    }
    await visitor.opensSample("organiser");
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
    await page.getByRole("radio", { name: phone ? "Graph" : "List" }).click();
    await look("connections, the other view");
    await page.goto(`${base}/people`);
    await page.getByRole("link", { name: "Ben" }).click();
    await look("person");
    await visitor.press("Remove Ben");
    await expect(page.getByRole("dialog").locator(".ui-button.is-danger")).toBeEnabled();
    await look("a question before removing");
    await page.keyboard.press("Escape");
    await page.goto(`${base}/find`);
    await page.getByRole("link", { name: /^Find a time with / }).first().click();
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
  await expect(asha.page.getByRole("button", { name: "Suggest this time" })).toBeVisible();
  await accessible(asha.page, "request to answer");
  await asha.page.keyboard.press("Escape");
  await asha.press("Accept");
  await asha.opensSession("Teach Mina SQL");
  await accessible(asha.page, "agreed session");
  await mina.asksFor("SQL", asha, inDays(3, "18:00"));
  await asha.accepts("Mina would like you to teach SQL");
  await asha.opensSession("Teach Mina SQL", { last: true });
  await asha.press("Cancel this session");
  await expect(asha.page.getByRole("dialog").locator(".ui-button.is-danger")).toBeEnabled();
  await accessible(asha.page, "a question before cancelling");
  await asha.press("Cancel the session");
  await expect(asha.page.getByText("Cancelled", { exact: true })).toBeVisible();
  await accessible(asha.page, "cancelled session");
  await later(2 * 24);
  await mina.go("Home");
  await expect(
    mina.page.getByRole("heading", { name: "Did SQL with Asha take place?" }),
  ).toBeVisible();
  await accessible(mina.page, "home, something to confirm");
  await mina.page.getByRole("link", { name: /^Answer with a note/ }).click();
  await expect(mina.page.getByRole("radio", { name: /^Yes, it took place/ })).toBeAttached();
  await accessible(mina.page, "what happened");
  await mina.saysItTookPlace();
  await asha.answers("SQL", "Mina");
  await asha.saysItTookPlace();
  await expect(asha.page.getByText("Completed", { exact: true })).toBeVisible();
  await accessible(asha.page, "completed session");
  await asha.go("Connections");
  await asha.page.getByRole("radio", { name: "Learned with" }).click();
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
      // A choice shown as a card has its ring around the card, not around the small control.
      const outline = await here.evaluate(
        (one) => getComputedStyle(one.closest(".ui-card") ?? one).outlineStyle,
      );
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
  await tabTo(page, "Skills and goals");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("grid")).toBeVisible();
  await tabTo(page, "Monday 18:00");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await enter(mina, "See or add exact times");
  await expect(page.getByRole("list", { name: "Your free time" })).toContainText(
    "Tuesday 18:00 to 19:30",
  );
  await page.keyboard.press("Escape");

  // The connections, as a list.
  await page.reload();
  await expect(page.getByRole("grid")).toBeVisible();
  await enter(mina, "Connections");
  await expect(page.getByRole("radio", { name: "List" })).toBeVisible();
  await tabTo(page, "Graph");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /Asha can teach you SQL/ })).toBeVisible();
  await enter(mina, /Asha can teach you SQL/);
  await expect(page.getByRole("region", { name: "Asha", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Find a time with Asha" })).toBeVisible();
  await enter(mina, "Find a time with Asha");
  // Tomorrow, in the month, with the arrow keys. A list of starts is chosen from as a screen
  // reader or a script does it, because its own keys differ by browser.
  const tomorrow = new Date(`${inDays(1, "12:00")}:00Z`);
  // The calendar is one stop for Tab, and the arrow keys move from day to day.
  await tabTo(page, /^\d+ [A-Z]\w+, \w+day/);
  const day = page.locator(":focus");
  /** How many days the focused one is after tomorrow. */
  const off = async () => {
    const said = (await day.getAttribute("aria-label"))!.split(",")[0]!;
    const year = tomorrow.getUTCFullYear();
    const days = Math.round(
      (Date.parse(`${said} ${year} 12:00 UTC`) - tomorrow.getTime()) / 86_400_000,
    );
    return days > 180 ? days - 365 : days < -180 ? days + 365 : days;
  };
  for (let n = 0; n < 60 && (await off()) !== 0; n++)
    await page.keyboard.press((await off()) > 0 ? "ArrowLeft" : "ArrowRight");
  expect(await off()).toBe(0);
  await page.keyboard.press("Enter");
  await (await tabTo(page, /^(Another start|Start)/)).selectOption({ label: "18:00" });
  await enter(mina, "Ask Asha");
  await expect(page.getByRole("heading", { name: "Asha has your request" })).toBeVisible();
  await enter(mina, "See your requests");
  await expect(mina.request("You asked Asha to teach you SQL")).toBeVisible();

  await asha.page.reload();
  await expect(asha.page.getByRole("heading", { level: 1 })).toBeVisible();
  await enter(asha, "Home");
  await expect(asha.page.getByRole("button", { name: "Accept" })).toBeVisible();
  await enter(asha, "Accept");
  await expect(asha.page.getByText("Accepted. The session is booked.")).toBeVisible();
  await later(2 * 24);
  for (const person of [mina, asha]) {
    await expect(person.page.getByRole("heading", { level: 1 })).toBeVisible();
    await enter(person, "Home");
    const say = person.page.getByRole("link", { name: /^Answer with a note/ });
    await expect(say).toBeVisible();
    await enter(person, /^Answer with a note/);
    await expect(person.page.getByRole("radio").first()).toBeAttached();
    await tabTo(person.page, "Yes, it took place");
    await person.page.keyboard.press("Space");
    await enter(person, "Save my answer");
    await expect(person.page.getByText("You said that it took place")).toBeVisible();
  }
  await expect(asha.page.getByText("Completed", { exact: true })).toBeVisible();
});

test("5.1 loading, failure and recovery", async ({ browser }) => {
  // The browser reports each blocked request by itself, so only page errors are counted.
  const faults: string[] = [];
  const visitor = await newBrowser(browser, faults, "Visitor");
  const { page } = visitor;
  await visitor.opensSample("member");
  const base = page.url();

  // While it loads, the page says so.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/suggestions**", async (route) => {
    await held;
    await route.continue();
  });
  await visitor.go("Find people");
  await expect(page.locator(".ui-skeleton").getByText("Loading").first()).toBeAttached();
  release();
  await expect(await visitor.suggestion("Ben")).toBeVisible();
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
    await page.reload();
    await visitor.go(tab);
    if (part === "availability") await page.getByRole("tab", { name: "Free time" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "cannot be reached" });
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
  await (await visitor.suggestion("Ben")).getByRole("link", { name: "Find a time with Ben" }).click();
  const message = page.getByLabel("Message to Ben");
  await message.fill("Could we look at components?");
  await page.route("**/requests", (route) => route.abort());
  await visitor.press("Ask Ben");
  await expect(page.getByRole("alert")).toContainText("The server cannot be reached. Try again.");
  await expect(message).toHaveValue("Could we look at components?");
  await page.unroute("**/requests");
  await visitor.press("Ask Ben");
  await expect(page.getByRole("heading", { name: "Ben has your request" })).toBeVisible();
  await page.getByRole("link", { name: "See your requests" }).click();
  await visitor
    .request(/^You asked Ben /)
    .getByRole("button", { name: "Withdraw" })
    .click();
  await expect(page.getByText("Withdrawn.", { exact: true })).toBeVisible();
  expect(faults).toEqual([]);
  await page.context().close();
});

test("5.8 with reduced motion nothing moves, and nothing is missing", async ({ browser }) => {
  const read = async (reducedMotion: "reduce" | "no-preference") => {
    const visitor = await newBrowser(browser, [], "Visitor", { reducedMotion });
    const { page } = visitor;
    await page.goto("/");
    await expect(page.locator(".landing-crowd")).toBeVisible();
    // Reduced motion cuts a movement to a hundredth of a millisecond, so it has ended by the
    // second frame. On a busy machine the first may not have been drawn yet.
    if (reducedMotion === "reduce")
      await page.evaluate(async () => {
        for (let n = 0; n < 2; n++) await new Promise(requestAnimationFrame);
      });
    const moving = await page.evaluate(() => document.getAnimations().length);
    const landing = await page.locator("main").innerText();
    await visitor.opensSample("member");
    await visitor.go("Connections");
    const picture = page.getByRole("group", { name: /Choose someone to see/ });
    await expect(picture).toBeVisible();
    const graph = await picture.innerText();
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

test("5.6 going through a graph with 60 people is smooth", async ({ browser }) => {
  const visitor = await newBrowser(browser, [], "Visitor");
  const { page } = visitor;
  // The sample links Asha to fewer people, so this one answer is made larger for the measurement.
  await page.route("**/graph?**", async (route) => {
    const answer = await route.fetch();
    const graph = await answer.json();
    const [first, second] = graph.skills;
    graph.people = Array.from({ length: 60 }, (_, n) => ({
      id: `person-${n}`,
      display_name: `Learner${n} Test`,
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
  await visitor.opensSample("member");
  await visitor.go("Connections");
  // So many people begin as a list, with everyone in it. The picture says how many it leaves out.
  const list = page.locator(".connections-list button");
  await expect(list).toHaveCount(60);
  await page.getByRole("radio", { name: "Graph" }).click();
  await expect(page.getByText(/^Showing \d+ of 60 people$/)).toBeVisible();
  const faces = page
    .getByRole("group", { name: /Choose someone to see/ })
    .getByRole("button", { name: /^Learner/ });
  expect(await faces.count()).toBeGreaterThan(8);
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
  const chosen = page.locator(".connections-aside h2");
  for (let n = 0; n < 8; n++) {
    const before = await chosen.innerText();
    await faces.and(page.locator('[aria-pressed="false"]')).nth(n).click();
    await expect(chosen).not.toHaveText(before);
  }
  await page.getByRole("radio", { name: "List" }).click();
  await list.first().hover();
  for (let n = 0; n < 60; n++) await page.mouse.wheel(0, n < 30 ? 120 : -120);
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
  await mina.go("My skills and time");
  await mina.addsGoal("Pneumonoultramicroscopic".repeat(11), "SQL");
  await mina.asksFor("SQL", asha, inDays(2, "18:00"));
  await asha.accepts("Mina would like you to teach SQL");
  for (const size of [
    { width: 360, height: 800 },
    { width: 1366, height: 768 },
  ])
    for (const person of [asha, mina]) {
      await person.page.setViewportSize(size);
      for (const tab of ["Home", "Find people", "Requests", "Sessions", "Connections", "People"])
        await person.go(tab);
      // These show the same names and the goal, once everything has been loaded.
      const { page } = person;
      const community = page.url().match(/#\/space\/[^/?]+/)?.[0];
      const places = ["", "/find", "/progress", "/resources"];
      if (person === mina) {
        await page.goto(`/${community}/find`);
        const why = page.locator(".discover-why").getByText(/^Pneumonoultra/);
        await expect(why).toBeVisible();
        const link = await page.locator('main a[href*="/people/"]').first().getAttribute("href");
        const asked = link?.match(/people\/([0-9a-f-]+)/)?.[1];
        expect(asked).toBeTruthy();
        places.push(`/people/${asked}`, `/ask/${asked}`);
      }
      for (const place of places) {
        await page.goto(`/${community}${place}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expect(page.locator(".ui-skeleton")).toHaveCount(0);
        await noSidewaysScrolling(page);
      }
      await person.opensSession(person === asha ? "Teach Mina SQL" : "Learn SQL with");
      await expect(person.page.getByRole("textbox", { name: "Agenda" })).toBeVisible();
      await noSidewaysScrolling(person.page);
    }
  expect(browser.isConnected()).toBe(true);
});

test("the week, with a mouse and with a finger", async ({ browser }) => {
  // Half hours are painted on the wider week. On a phone each day has four large parts instead.
  for (const hasTouch of [false, true]) {
    const visitor = await newBrowser(browser, [], "Visitor", {
      hasTouch,
      viewport: { width: 900, height: 1400 },
    });
    const { page } = visitor;
    await visitor.opensSample("member");
    await visitor.go("My skills and time");
    await page.getByRole("tab", { name: "Free time" }).click();
    const cell = (name: string) => page.getByRole("gridcell", { name, exact: true });
    await cell("Wednesday 12:00").scrollIntoViewIfNeeded();
    const saved = () =>
      page.waitForResponse(
        (answer) => answer.url().endsWith("/me/availability") && answer.request().method() === "PUT",
      );
    const stroke = async (from: string, to: string) => {
      const done = saved();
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
      await done;
    };
    const times = async (check: (list: Locator) => Promise<void>) => {
      await check(await visitor.exactTimes());
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
    };
    await stroke("Wednesday 12:00", "Wednesday 14:30");
    await times((list) => expect(list).toContainText("Wednesday 12:00 to 15:00"));
    // The same movement over free time takes a part away again.
    await stroke("Wednesday 13:00", "Wednesday 13:30");
    await times(async (list) => {
      await expect(list).toContainText("Wednesday 12:00 to 13:00");
      await expect(list).toContainText("Wednesday 14:00 to 15:00");
    });
    await page.reload();
    await times(async (list) => {
      await expect(list).toContainText("Wednesday 14:00 to 15:00");
      for (const start of ["12:00", "14:00"]) {
        const done = saved();
        await visitor.press(`Remove Wednesday ${start}`);
        await done;
      }
      await expect(list.getByText(/Wednesday 1/)).toHaveCount(0);
    });

    // On a phone, one press takes a part of a day, and one more gives it back.
    if (hasTouch) {
      await page.setViewportSize({ width: 390, height: 844 });
      const part = page.getByRole("button", { name: "Wednesday afternoon" });
      for (const pressed of ["true", "false"]) {
        const done = saved();
        await part.tap();
        await done;
        await expect(part).toHaveAttribute("aria-pressed", pressed);
      }
    }
    await page.context().close();
  }
});

test("a link with an invite, for someone without an account", async ({ register, browser }) => {
  const asha = await register("Asha");
  await together([asha]);
  await asha.go("Invites");
  await asha.press("Create an invite");
  const code = await asha.page.locator("code").innerText();
  const guest = await newBrowser(browser, [], "Guest");
  const { page } = guest;
  await page.goto(`/#/join/${code}`);
  await expect(page.getByText("You have an invite code.")).toBeVisible();
  await page.getByLabel("Name others will see").fill("Guest");
  await page.getByLabel("Email").fill(guest.email);
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await guest.press("Create account");
  await expect(page.getByLabel("Invite code")).toHaveValue(code);
  await guest.press("Join");
  await expect(page.getByRole("heading", { name: "Welcome to Robotics Club" })).toBeVisible();
  // A member is not offered the page for organisers, and cannot open it by its address.
  await page.goto(`${page.url()}/organise`);
  await expect(page.getByRole("heading", { name: "Only organisers can open this" })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^(Skills|Invites|Settings)/ })).toHaveCount(0);
  await page.getByRole("link", { name: "See who is here" }).click();
  await expect(page.getByRole("button", { name: "Leave Robotics Club" })).toBeVisible();
  await page.context().close();
});
