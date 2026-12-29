// The ways in, the settings, and the pages around them, through the real server.
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect, newBrowser, noSidewaysScrolling, PASSWORD, type Person, test } from "./people";

const heading = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });
const password = (page: Page, label = "Password") => page.getByLabel(label, { exact: true });

async function visitor(browser: Browser, name = "Visitor") {
  const faults: string[] = [];
  return { person: await newBrowser(browser, faults, name), faults };
}

async function createsAccount({ page, name, email }: Person) {
  await page.getByLabel("Name others will see").fill(name);
  await page.getByLabel("Email").fill(email);
  await password(page).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

/** A change through the API, by the person who is signed in on this page. */
async function api<T>(page: Page, path: string, data?: unknown, method = "POST"): Promise<T> {
  const { csrf_token } = await (await page.request.get("/api/v1/me")).json();
  const answer = await page.request.fetch(`/api/v1${path}`, {
    method: data === undefined ? "GET" : method,
    data,
    headers: {
      Origin: new URL(page.url()).origin,
      "X-CSRF-Token": csrf_token,
      "Idempotency-Key": crypto.randomUUID(),
    },
  });
  expect(answer.ok(), `${path}: ${answer.status()} ${await answer.text()}`).toBe(true);
  return answer.status() === 204 ? (undefined as T) : answer.json();
}

async function accessible(page: Page, where: string) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(".ui-skeleton")).toHaveCount(0);
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((one) => one.finished.catch(() => {}))),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const found = violations.map(
    (one) => `${one.id}: ${one.nodes.map((node) => node.html.slice(0, 160)).join(" | ")}`,
  );
  expect.soft(found, where).toEqual([]);
  await noSidewaysScrolling(page);
}

test("a visitor is inside with one press, as the person that was chosen", async ({ browser }) => {
  const { person, faults } = await visitor(browser);
  const { page } = person;
  await page.goto("/");
  await page.getByRole("link", { name: "Try as guest" }).first().click();
  const enter = page.getByRole("button", { name: /^Enter as / });
  await expect(enter).toBeEnabled();
  const first = await enter.innerText();

  // Another situation, and then someone else in it
  await page.getByRole("radio", { name: "Swapping skills" }).check({ force: true });
  await expect(enter).not.toHaveText(first);
  const second = await enter.innerText();
  await page.getByRole("button", { name: "Someone else" }).click();
  await expect(enter).toBeEnabled();
  await expect(enter).not.toHaveText(second);
  const third = await enter.innerText();

  // The whole profile can be changed, and comes back
  await page.getByRole("button", { name: "Change the profile" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name", { exact: true }).fill("Zoya");
  await sheet.getByRole("button", { name: "Auto-fill again" }).click();
  await expect(sheet.getByLabel("Name", { exact: true })).toHaveValue(third.replace("Enter as ", ""));
  await sheet.getByLabel("Name", { exact: true }).fill("Zoya");
  await sheet.getByRole("button", { name: "Use this profile" }).click();
  await page.getByRole("button", { name: "Enter as Zoya" }).click();
  await expect(page).toHaveURL(/#\/space\/[0-9a-f-]+$/);
  await expect(page.getByText("Sample. Everyone here is invented.")).toBeVisible();
  expect((await api<{ user: { display_name: string } }>(page, "/me")).user.display_name).toBe("Zoya");

  // A guest can start again, but has no password to change
  await page.goto("/#/settings/visit");
  await expect(page.getByRole("heading", { name: "You are trying Peerloom as Zoya" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Password/ })).toHaveCount(0);
  await page.locator("main").getByRole("button", { name: "Reset demo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset demo" }).click();
  await expect(page).toHaveURL(/#\/space\/[0-9a-f-]+$/);
  await page.goto("/#/demo");
  await expect(page.getByRole("link", { name: "Go back in as Zoya" })).toBeVisible();
  await page.context().close();
  expect(faults).toEqual([]);
});

test("the guest page says why someone cannot enter, and the way that is left", async ({ browser }) => {
  const { person, faults } = await visitor(browser);
  const { page } = person;
  const refuse = (path: string, status: number, code: string, title: string) =>
    page.route(`**/api/v1${path}`, (route) =>
      route.fulfill({
        status,
        contentType: "application/problem+json",
        body: JSON.stringify({ type: "about:blank", title, status, code }),
      }),
    );
  await refuse("/auth/guest", 503, "demo_full", "Every place is taken. Try again in a few minutes.");
  await page.goto("/#/demo");
  await page.getByRole("button", { name: /^Enter as / }).click();
  await expect(page.getByRole("alert")).toContainText("Every place is taken");
  await expect(page.getByRole("alert").getByRole("link", { name: "create an account" })).toBeVisible();

  await refuse("/auth/register", 403, "guests_only", "This is a demonstration. Try it as a guest.");
  await page.goto("/#/register");
  await createsAccount(person);
  await expect(heading(page, "This is a demonstration")).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Try as guest" })).toBeVisible();
  await page.context().close();
  expect(faults).toEqual([]);
});

test("a server without accounts never asks for an email, and has a privacy page", async ({
  browser,
}) => {
  const { person, faults } = await visitor(browser);
  const { page } = person;
  await page.route("**/api/v1/demo/scenarios", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), guests_only: true } });
  });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Try as guest" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Create an account" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveCount(0);
  await page.goto("/#/register");
  await expect(heading(page, "This is a demonstration")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveCount(0);

  await page.goto("/#/demo");
  await page.getByRole("link", { name: "privacy notice" }).click();
  await expect(heading(page, "Privacy")).toBeVisible();
  const main = page.locator("main");
  await expect(main).toContainText("Peerloom uses YouTube API Services");
  await expect(main.getByRole("link", { name: /^Google Privacy Policy/ })).toHaveAttribute(
    "href",
    "https://policies.google.com/privacy",
  );
  await expect(main.getByRole("link", { name: /^YouTube Terms of Service/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.context().close();
  expect(faults).toEqual([]);
});

test("an invite code is kept while someone creates an account", async ({ browser }) => {
  const { person: owner, faults } = await visitor(browser, "Asha Rao");
  await owner.page.goto("/#/register");
  await createsAccount(owner);
  await expect(owner.page).toHaveURL(/#\/welcome/);
  await owner.page.goto("/#/communities");
  await expect(heading(owner.page, "Find your first community")).toBeVisible();
  await owner.page.getByLabel("Name of the community").fill("Robotics Club");
  await owner.press("Create");
  await expect(owner.page).toHaveURL(/#\/space\//);
  const space = owner.page.url().split("/space/")[1]!.split("/")[0];
  const { code } = await api<{ code: string }>(owner.page, `/spaces/${space}/invites`, {});

  const { person: guest } = await visitor(browser, "Ben Osei");
  const { page } = guest;
  await page.goto(`/#/join/${code}`);
  await expect(page.getByText("You have an invite code.")).toBeVisible();
  await createsAccount(guest);
  await expect(heading(page, "Join a community")).toBeVisible();
  await expect(page.getByLabel("Invite code")).toHaveValue(code);
  await guest.press("Join");
  await expect(page).toHaveURL(new RegExp(`#/space/${space}`));
  await page.goto("/#/communities");
  await expect(page.locator("main").getByRole("link", { name: /Robotics Club/ })).toBeVisible();

  // A code that is wrong is refused where it was written
  await page.goto("/#/join/not-a-code");
  await guest.press("Join");
  await expect(page.getByRole("alert")).toContainText("This invite code is not valid");
  await page.context().close();
  await owner.page.context().close();
  expect(faults).toEqual([]);
});

test("someone changes, publishes, blocks and deletes in the settings", async ({ browser }) => {
  const { person, faults } = await visitor(browser, "Tara Iyer");
  const { page } = person;
  await page.goto("/#/register");
  await createsAccount(person);
  await expect(page).toHaveURL(/#\/welcome/);
  const space = await api<{ id: string }>(page, "/spaces", { name: "Chess", time_zone: "Asia/Kolkata" });
  const skills = await api<{ items: { id: string; name: string }[] }>(page, `/spaces/${space.id}/skills`);
  const skill = skills.items.find((one) => one.name === "Python") ?? skills.items[0]!;
  await api(page, `/spaces/${space.id}/me/skills`, {
    skill_id: skill.id,
    direction: "learn",
    level: 0,
    target_level: 2,
  });

  await page.goto("/#/settings/account");
  await page.getByLabel("Name others will see").fill("Tara I.");
  await person.press("Save");
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto("/#/settings/password");
  await password(page, "Current password").fill("not my password");
  await password(page, "New password").fill("another horse battery");
  await person.press("Change password");
  await expect(page.getByRole("alert")).toBeVisible();
  await password(page, "Current password").fill(PASSWORD);
  await password(page, "New password").fill("another horse battery");
  await person.press("Change password");
  await expect(page.getByText("Password changed.")).toBeVisible();
  await page.goto("/#/settings/devices");
  await person.press("Sign out every other browser");
  await expect(page.getByText("Every other browser is signed out.")).toBeVisible();

  // Strangers see only what is chosen here
  await page.goto("/#/settings/privacy");
  const preview = page.getByRole("region", { name: "What a stranger sees" });
  await page.getByLabel("Public name").fill("Tee");
  await person.press("Switch on discovery");
  await expect(page.getByRole("alert")).toContainText("Choose at least one skill");
  await page.getByRole("button", { name: `Learn ${skill.name}` }).click();
  await page.getByRole("checkbox", { name: "Tuesday evening" }).check();
  await expect(preview).toContainText("Tee");
  await expect(preview).toContainText("Tuesday evening");
  await expect(preview).not.toContainText("Tara");
  await person.press("Switch on discovery");
  await expect(page.getByRole("button", { name: "Save what strangers see" })).toBeVisible();
  const mine = await api<{ on: boolean; public_name: string; usual_times: string[] }>(
    page,
    "/me/discovery",
  );
  expect(mine).toMatchObject({ on: true, public_name: "Tee", usual_times: ["1_evening"] });
  await person.press("Switch off discovery");
  await page.getByRole("dialog").getByRole("button", { name: "Switch off discovery" }).click();
  await expect(page.getByRole("button", { name: "Switch on discovery" })).toBeVisible();

  await page.getByRole("switch", { name: /^Show my studies/ }).click();
  await expect(page.getByRole("switch", { name: /^Show my studies/ })).not.toBeChecked();
  await page.goto("/#/settings/blocked");
  await expect(page.getByRole("heading", { name: "You have not blocked anyone" })).toBeVisible();

  await page.goto("/#/settings/delete");
  await person.press("Delete my account");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Chess is closed, because nobody else is in it");
  await password(page, "Current password").fill("another horse battery");
  await dialog.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(page.getByRole("link", { name: "Try as guest" }).first()).toBeVisible();
  expect((await page.request.get("/api/v1/me")).status()).toBe(401);
  await page.context().close();
  expect(faults).toEqual([]);
});

test("someone is unblocked by the name that was seen", async ({ browser }) => {
  const { person: asha, faults } = await visitor(browser, "Asha Rao");
  const { person: ben } = await visitor(browser, "Ben Osei");
  for (const one of [asha, ben]) {
    await one.page.goto("/#/register");
    await createsAccount(one);
    await expect(one.page).toHaveURL(/#\/welcome/);
  }
  const space = await api<{ id: string }>(asha.page, "/spaces", { name: "Chess", time_zone: "UTC" });
  const { code } = await api<{ code: string }>(asha.page, `/spaces/${space.id}/invites`, {});
  await api(ben.page, "/invites/accept", { code });
  const { items } = await api<{ items: { id: string; display_name: string }[] }>(
    asha.page,
    `/spaces/${space.id}/members`,
  );
  const membership_id = items.find((one) => one.display_name === "Ben Osei")!.id;
  await api(asha.page, "/blocks", { space_id: space.id, membership_id });
  await asha.page.goto("/#/settings/blocked");
  await asha.press("Unblock Ben Osei");
  await expect(asha.page.getByRole("heading", { name: "You have not blocked anyone" })).toBeVisible();
  await asha.page.context().close();
  await ben.page.context().close();
  expect(faults).toEqual([]);
});

test("the keyboard alone is enough to enter as a guest and to sign in", async ({ browser }) => {
  const { person, faults } = await visitor(browser);
  const { page } = person;
  /** Tab until this has the focus, and fail when it cannot be reached. */
  const reach = async (role: "link" | "button" | "radio" | "textbox", name: string | RegExp) => {
    const wanted = page.getByRole(role, { name }).first();
    await expect(wanted).toBeVisible();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      if (await wanted.evaluate((one) => one === document.activeElement)) return;
    }
    throw new Error(`Tab does not reach ${name}`);
  };
  await page.goto("/");
  await reach("link", "Try as guest");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /^Enter as / })).toBeEnabled();
  await reach("radio", "Starting from zero");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Looking for a mentor" })).toBeChecked();
  await expect(page.getByRole("button", { name: /^Enter as / })).toBeEnabled();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("link", { name: "privacy notice" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Change the profile" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Change the profile" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: /^Enter as / })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/space\//);
  await page.context().close();

  const { person: other } = await visitor(browser, "Ben Osei");
  await other.page.goto("/#/register");
  await other.page.getByLabel("Name others will see").focus();
  await other.page.keyboard.type("Ben Osei");
  await other.page.keyboard.press("Tab");
  await other.page.keyboard.type(other.email);
  await other.page.keyboard.press("Tab");
  await other.page.keyboard.type(PASSWORD);
  await other.page.keyboard.press("Enter");
  await expect(other.page).toHaveURL(/#\/welcome/);
  await other.page.context().close();
  expect(faults).toEqual([]);
});

for (const [width, height] of [
  [1366, 768],
  [360, 800],
] as const)
  test(`every page here is accessible at ${width} by ${height}`, async ({ browser }) => {
    const { person, faults } = await visitor(browser, "Tara Iyer");
    const { page } = person;
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await accessible(page, "landing");
    for (const path of ["how-it-works", "sign-in", "demo"]) {
      await page.goto(`/#/${path}`);
      if (path === "demo")
        await expect(page.getByRole("button", { name: /^Enter as / })).toBeEnabled();
      await accessible(page, path);
    }
    await page.getByRole("button", { name: "Change the profile" }).click();
    await accessible(page, "the profile of a guest");
    await page.goto("/#/register");
    await accessible(page, "register");
    await createsAccount(person);
    await expect(page).toHaveURL(/#\/welcome/);
    const parts = ["account", "password", "devices", "privacy", "blocked", "delete"];
    for (const path of ["communities", ...parts.map((part) => `settings/${part}`), "nowhere"]) {
      await page.goto(`/#/${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await accessible(page, path);
    }
    await page.context().close();
    expect(faults).toEqual([]);
  });
