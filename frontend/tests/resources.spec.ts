// Finding, keeping and sharing videos from YouTube, and the navigation around them. The server
// has a stand-in for YouTube (backend/tests/fake_youtube.py), so nothing goes outside.
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import type { FoundVideos } from "../src/contracts";
import { expect, inDays, newBrowser, noSidewaysScrolling, PASSWORD, test } from "./people";

type Id = { id: string };
type Items<T> = { items: T[] };

/** Someone with an account and a browser. */
async function someone(browser: Browser, name: string, faults: string[]) {
  const { page, email } = await newBrowser(browser, faults, name);
  // Pictures of videos. One of them cannot be loaded.
  await page.context().route("https://i.ytimg.com/**", (route) =>
    route.request().url().includes("_00/")
      ? route.abort()
      : route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"/>',
        }),
  );
  let token = "";
  const call = async <T = Id>(method: string, path: string, data?: unknown): Promise<T> => {
    const origin = test.info().project.use.baseURL ?? "";
    const answer = await page.context().request.fetch(`${origin}/api/v1${path}`, {
      method,
      data,
      headers: { Origin: origin, "X-CSRF-Token": token, "Idempotency-Key": crypto.randomUUID() },
    });
    expect(answer.ok(), `${method} ${path}: ${await answer.text()}`).toBe(true);
    const body = answer.status() === 204 ? null : await answer.json();
    if (body?.csrf_token) token = body.csrf_token;
    return body as T;
  };
  await call("POST", "/auth/register", {
    display_name: name,
    email,
    password: PASSWORD,
    time_zone: "Asia/Kolkata",
  });
  return { page, call };
}

/** Lina teaches Python to Tara, and they have agreed on a time. */
async function two(browser: Browser, faults: string[]) {
  const lina = await someone(browser, "Lina", faults);
  const tara = await someone(browser, "Tara", faults);
  const { id } = await lina.call("POST", "/spaces", {
    name: "Robotics Club",
    time_zone: "Asia/Kolkata",
  });
  const s = `/spaces/${id}`;
  const { code } = await lina.call<{ code: string }>("POST", `${s}/invites`, {
    max_uses: 5,
    valid_days: 2,
  });
  await tara.call("POST", "/invites/accept", { code });
  const { items } = await tara.call<Items<Id & { name: string }>>("GET", `${s}/skills`);
  const python = items.find((one) => one.name === "Python")?.id;
  const { my_membership_id: to } = await lina.call<{ my_membership_id: string }>("GET", s);
  await lina.call("POST", `${s}/me/skills`, {
    skill_id: python,
    direction: "teach",
    level: 3,
    open_to_requests: true,
  });
  await tara.call("POST", `${s}/me/skills`, {
    skill_id: python,
    direction: "learn",
    level: 0,
    target_level: 2,
  });
  const asked = await tara.call("POST", `${s}/requests`, {
    to,
    skill_id: python,
    starts_at: `${inDays(2, "18:00")}:00+05:30`,
    minutes: 60,
    kind: "teach",
  });
  await lina.call("POST", `${s}/requests/${asked.id}/accept`);
  const coming = await tara.call<Items<Id>>("GET", `${s}/sessions?when=upcoming`);
  return { lina, tara, at: `/#/space/${id}`, session: coming.items[0]?.id };
}

async function accessible(page: Page, where: string) {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((one) => one.finished.catch(() => {}))),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found = violations
    .filter((one) => ["serious", "critical"].includes(one.impact ?? ""))
    .map((one) => `${one.id}: ${one.nodes.map((node) => node.html.slice(0, 160)).join(" | ")}`);
  expect(found, where).toEqual([]);
  await noSidewaysScrolling(page);
}

const videos = (page: Page) => page.getByRole("list", { name: /^From YouTube for/ });
let faults: string[];
test.beforeEach(() => {
  faults = [];
});
test.afterEach(() => expect(faults).toEqual([]));

test("a search is made only when it is sent, and the address keeps it", async ({ browser }) => {
  const { page } = await someone(browser, "Tara", faults);
  const searches: string[] = [];
  page.on("request", (one) => {
    if (one.url().includes("/videos/search")) searches.push(one.url());
  });
  await page.goto("/#/resources");
  const words = page.getByRole("searchbox", { name: "What do you want to learn?" });
  await expect(words).toBeVisible();
  await expect(page.getByText("76 free lessons from other sites.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^YouTube Terms of Service/ })).toHaveAttribute(
    "href",
    "https://www.youtube.com/t/terms",
  );
  await expect(page.getByRole("link", { name: /^Google Privacy Policy/ })).toBeVisible();

  // With the keyboard alone.
  await words.focus();
  await page.keyboard.type("p");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Write at least two letters.")).toBeVisible();
  await page.keyboard.type("ython");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Beg");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Hin");
  expect(searches).toEqual([]);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Results for “python”" })).toBeFocused();
  await expect(videos(page).getByRole("listitem").filter({ has: page.locator("a") })).toHaveCount(12);
  await expect(page).toHaveURL(/resources\?q=python&level=beginner&language=hi$/);
  expect(searches).toHaveLength(1);
  expect(searches[0]).toMatch(/q=python&level=beginner&language=hi$/);

  // Apart from the checked lessons, with its source, and not reviewed.
  const youtube = page.getByRole("region", { name: "From YouTube" });
  await expect(youtube.getByText("Peerloom has not reviewed these.")).toBeVisible();
  await expect(youtube.locator("header").getByRole("img", { name: "YouTube" })).toBeVisible();
  const checked = page.getByRole("region", { name: "Checked by Peerloom" });
  await expect(checked.getByRole("link", { name: "All Python lessons" })).toBeVisible();
  await expect(checked.getByRole("link", { name: /in Hindi/i })).toBeVisible();

  // Exactly as YouTube gives it: the words, their order, the length and the number of videos.
  const first = videos(page).locator(".videos-card").nth(0);
  await expect(first.locator("b")).toHaveText("python beginner tutorial in one hour");
  await expect(first).toContainText("Example Lessons & More");
  await expect(first).toContainText("1:02:03");
  await expect(first).toContainText("1 Mar 2026");
  await expect(first.locator(".videos-picture svg")).toBeVisible(); // Its picture failed.
  await expect(first.getByRole("link")).toHaveAttribute("target", "_blank");
  await expect(first.getByRole("link")).toHaveAttribute("rel", /noopener/);
  const list = videos(page).locator(".videos-card").nth(2);
  await expect(list).toContainText("24 videos");
  await expect(list.locator("img").first()).toHaveAttribute("referrerpolicy", "no-referrer");
  await accessible(page, "results");

  // Other words are another step in the history. Back and reloading show the search again.
  await page.getByLabel("Kind").selectOption("Playlists");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(videos(page).locator(".videos-card")).toHaveCount(1);
  await page.goBack();
  await expect(page.getByLabel("Kind")).toHaveValue("");
  await expect(videos(page).locator(".videos-card")).toHaveCount(12);
  await page.reload();
  await expect(words).toHaveValue("python");
  await expect(videos(page).locator(".videos-card")).toHaveCount(12);
});

test("a video is saved, finished, and added to a session where the other sees it", async ({
  browser,
}) => {
  const { lina, tara, at, session } = await two(browser, faults);
  const { page } = tara;
  await page.goto(`${at}/resources`);
  await page.getByRole("link", { name: /^Python for beginners/ }).click(); // An idea
  const card = videos(page).locator(".videos-card").nth(1);
  const title = await card.locator("b").innerText();
  await card.getByRole("button", { name: /^Save\b/ }).click();
  await expect(card.getByRole("button", { name: /^Saved\b/ })).toHaveAttribute("aria-pressed", "true");
  await card.getByRole("button", { name: /^Add to a session/ }).click();
  const dialog = page.getByRole("dialog", { name: "Add to a session" });
  await dialog.getByRole("button", { name: "Add to Learn Python with Lina" }).click();
  await expect(page.getByText("Added to “Learn Python with Lina”.")).toBeVisible();
  // A second one keeps the first.
  const next = videos(page).locator(".videos-card").nth(4);
  await next.getByRole("button", { name: /^Add to a session/ }).click();
  await dialog.getByRole("button", { name: /^Add to Learn Python/ }).click();
  await expect(dialog).toBeHidden();
  await card.getByRole("button", { name: /^Mark as finished/ }).click();
  await expect(card.getByRole("button", { name: /^Finished\b/ })).toBeVisible();

  await page.getByRole("link", { name: "Saved and finished" }).click();
  const finished = page.getByRole("list", { name: "Finished, from YouTube" });
  await expect(finished.locator(".videos-card")).toHaveCount(1);
  await expect(finished).toContainText(title);
  await expect(page.getByRole("heading", { name: "From YouTube, not reviewed" })).toBeVisible();
  await accessible(page, "saved");

  // Lina sees both, removes one, and adds a checked lesson. Each is in its own list.
  const other = lina.page;
  await other.goto(`${at}/sessions/${session}`);
  await expect(other.getByRole("heading", { name: "From YouTube, not reviewed" })).toBeVisible();
  await expect(other.getByRole("button", { name: /^Remove python/i })).toHaveCount(2);
  await other.getByRole("button", { name: /^Remove python/i }).last().click();
  await expect(other.getByRole("button", { name: /^Remove python/i })).toHaveCount(1);
  await other.getByRole("button", { name: "Add resources" }).click();
  await other.getByRole("checkbox", { name: /^An Informal Introduction/ }).click();
  await other.getByRole("button", { name: "Save 2 resources" }).click();
  await expect(other.getByRole("heading", { name: "Checked by Peerloom" })).toBeVisible();
  await expect(other.getByRole("link").filter({ hasText: title })).toBeVisible();
  await accessible(other, "a session");
});

test("without results the page says why, and the lessons and YouTube still work", async ({
  browser,
}) => {
  const { page } = await someone(browser, "Tara", faults);
  const onYouTube = page.getByRole("link", { name: /^Search on YouTube/ });
  for (const [words, says] of [
    ["python used up", "Today’s searches are used up"],
    ["python broken", "YouTube did not answer"],
    ["python nothing", "YouTube found nothing for this"],
  ] as const) {
    await page.goto(`/#/resources?q=${encodeURIComponent(words)}`);
    await expect(page.getByRole("heading", { name: says })).toBeVisible();
    await expect(onYouTube).toHaveAttribute("href", /^https:\/\/www\.youtube\.com\/results\?.*python/);
    await expect(page.getByRole("region", { name: "Checked by Peerloom" })).toBeVisible();
  }

  // What this server cannot be brought to say by itself.
  let answer: Partial<FoundVideos> | null = { state: "off" };
  await page.route("**/api/v1/videos/search?*", (route) =>
    answer
      ? route.fulfill({
          json: {
            items: [],
            read_at: null,
            again_at: null,
            search_url: "https://www.youtube.com/results?search_query=python",
            ...answer,
          },
        })
      : route.abort(),
  );
  await page.goto("/#/resources?q=python+one");
  await expect(page.getByRole("heading", { name: "Your search is ready on YouTube" })).toBeVisible();
  await expect(onYouTube).toBeVisible();
  await accessible(page, "off");
  answer = { state: "wait", again_at: `${inDays(1, "13:30")}:00+05:30` };
  await page.goto("/#/resources?q=python+two");
  await expect(page.getByText("You can search here again tomorrow at 13:30.")).toBeVisible();
  answer = null;
  await page.goto("/#/resources?q=python+three");
  await expect(page.getByRole("alert")).toContainText("Peerloom cannot be reached");
  await expect(onYouTube).toBeVisible();
  // YouTube's details are cleared after 30 days. The link stays.
  await page.route("**/api/v1/videos/mine", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: "1",
            kind: "video",
            url: "https://www.youtube.com/watch?v=abcdefg",
            title: null,
            channel: null,
            thumbnail_url: null,
            published_at: null,
            seconds: null,
            videos_inside: null,
            language: null,
            saved: true,
            finished: false,
          },
        ],
      },
    }),
  );
  await page.goto("/#/resources?view=saved");
  await expect(page.getByRole("link", { name: /^A video on YouTube/ })).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=abcdefg",
  );
});

test("a finished step moves a shared path on", async ({ browser }) => {
  const { page } = await someone(browser, "Tara", faults);
  await page.goto("/#/resources?path=python-together");
  const path = page.getByRole("region", { name: "Python from zero, together" });
  const steps = page.locator(".resources-steps > li");
  await expect(path.getByText("0 of 5 steps finished")).toBeVisible();
  await expect(steps.nth(0)).toHaveAttribute("aria-current", "step");
  await steps.nth(0).getByRole("button", { name: /^Mark as finished/ }).click();
  await expect(path.getByRole("progressbar", { name: "1 of 5 steps finished" })).toBeVisible();
  await expect(steps.nth(0)).toContainText("Finished");
  await expect(steps.nth(1)).toContainText("Your next step");
});

test("the bar on a computer holds everything at every width", async ({ browser }) => {
  const { tara, at } = await two(browser, faults);
  const { page } = tara;
  await page.goto(`${at}/resources`);
  const bar = page.getByRole("navigation", { name: "Main" });
  await expect(bar.getByRole("link", { name: "Resources" })).toHaveAttribute("aria-current", "page");
  for (const width of [720, 768, 960, 1024, 1280, 1366, 1500]) {
    await page.setViewportSize({ width, height: 800 });
    await noSidewaysScrolling(page);
    await expect(bar.getByRole("link")).toHaveCount(width < 960 ? 4 : 6);
    const [name, tabs, end] = await Promise.all(
      [".app-space", ".app-tabs", ".app-bar-end"].map((one) => page.locator(one).boundingBox()),
    );
    expect(name!.x + name!.width, `name at ${width}`).toBeLessThanOrEqual(tabs!.x);
    expect(tabs!.x + tabs!.width, `tabs at ${width}`).toBeLessThanOrEqual(end!.x);
    expect((await page.locator(".app-space b").boundingBox())!.width).toBeGreaterThan(60);
  }
});

test("the bar on a phone hides nothing", async ({ browser }) => {
  const { tara, at, session } = await two(browser, faults);
  const { page } = tara;
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto(`${at}/resources?q=python`);
  await expect(videos(page)).toBeVisible();
  const bar = page.getByRole("navigation", { name: "Main" });
  await expect(bar.locator(":scope > :is(a, button)")).toHaveText([
    /Home/,
    /Discover/,
    /Sessions/,
    /Resources/,
    /Me/,
  ]);
  // No word of the bar is cut.
  expect(
    await bar.evaluate((nav) =>
      [...nav.children].filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.textContent),
    ),
  ).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await accessible(page, "results on a phone");

  for (const screen of [
    "/resources?q=python",
    "/resources?path=python-together",
    `/sessions/${session}`,
    "/profile",
    "/progress",
    "/community",
  ]) {
    await page.goto(`${at}${screen}`);
    await page.reload(); // Only the part after "#" changed.
    await expect(page.locator("main").getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator(".ui-skeleton, .videos-waiting")).toHaveCount(0);
    const hidden = await page.evaluate(async () => {
      const top = document.querySelector(".app-dock")!.getBoundingClientRect().top;
      const frame = () => new Promise(requestAnimationFrame);
      const found = [...document.querySelectorAll<HTMLElement>("main :is(a, button, input, textarea)")]
        .filter((one) => one.offsetHeight);
      const under: string[] = [];
      // Moving on with the keyboard never leaves the focus behind the bar.
      for (const one of found) {
        one.focus();
        await frame();
        if (document.activeElement === one && one.getBoundingClientRect().bottom > top)
          under.push(`focus: ${one.textContent}`);
      }
      scrollTo(0, document.documentElement.scrollHeight);
      await frame();
      for (const one of found)
        if (one.getBoundingClientRect().bottom > top) under.push(`end: ${one.textContent}`);
      return { under, tried: found.length };
    });
    expect(hidden.under, screen).toEqual([]);
    expect(hidden.tried, screen).toBeGreaterThan(1);
  }

  // Progress is behind "Me".
  await page.getByRole("button", { name: "Me", exact: true }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Progress" }).click();
  await expect(page).toHaveURL(/\/progress$/);
});
