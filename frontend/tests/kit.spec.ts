// The parts that every screen is made of, on the page /kit/: for a keyboard, a screen reader and a
// phone, with the rules for content that the real server sends.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { noSidewaysScrolling, settled } from "./people";

const faults: string[] = [];
test.beforeEach(async ({ page }) => {
  faults.length = 0;
  page.on("pageerror", (error) => faults.push(error.message));
  page.on("console", (one) => {
    if (one.type() === "error" && !one.text().startsWith("Failed to load")) faults.push(one.text());
  });
  await page.goto("/kit/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
test.afterEach(() => expect(faults).toEqual([]));

async function noSeriousFault(page: Page) {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((one) => ["serious", "critical"].includes(one.impact ?? ""));
  expect(serious.map((one) => `${one.id}: ${one.nodes.map((node) => node.html)}`)).toEqual([]);
}
const focused = (page: Page) => page.evaluate(() => document.activeElement?.textContent);

for (const [width, height] of [
  [1366, 768],
  [768, 1024],
  [360, 800],
] as const)
  test(`no serious fault and no sideways scrolling at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await noSidewaysScrolling(page);
    await noSeriousFault(page);
  });

for (const width of [1280, 360])
  test(`dialogs, sheets and menus work with the keyboard at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const open = (name: string) =>
      page.getByRole("button", { name, exact: true }).first().press("Enter");

    await open("Dialog");
    const dialog = page.getByRole("dialog", { name: "Add a language" });
    await expect(dialog).toBeVisible();
    await noSeriousFault(page);
    // The list opens above the dialog, and Escape closes only the list.
    await dialog.getByRole("button", { name: /^Language/ }).press("Enter");
    await page.keyboard.type("tami");
    await expect(page.getByRole("option", { name: "Tamil" })).toBeVisible();
    await noSeriousFault(page);
    await page.keyboard.press("Escape");
    await expect(page.getByPlaceholder("Search")).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /^Language/ }).press("Enter");
    await page.keyboard.type("tami");
    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("button", { name: /^Language/ })).toContainText("Tamil");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    // The focus goes back a moment after the panel has gone.
    await expect.poll(() => focused(page)).toBe("Dialog");

    await open("Sheet");
    await expect(page.getByRole("dialog", { name: "Ben" })).toBeVisible();
    await noSeriousFault(page);
    await page.keyboard.press("Escape");
    // The focus goes back a moment after the panel has gone.
    await expect.poll(() => focused(page)).toBe("Sheet");

    await open("Confirm");
    await page.getByRole("button", { name: "Cancel the session" }).press("Enter");
    await expect(page.getByText("The session is cancelled.")).toBeVisible();
    // The focus goes back a moment after the panel has gone.
    await expect.poll(() => focused(page)).toBe("Confirm");

    await open("Menu");
    await expect(page.getByRole("menuitem", { name: "Profile" })).toBeFocused();
    await noSeriousFault(page);
    await page.keyboard.press("End");
    await expect(page.getByRole("menuitem", { name: "Block Ben" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Blocked.")).toBeVisible();

    await open("Popover");
    await expect(page.getByText("Riverside Makers Club")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Riverside Makers Club")).toBeHidden();
    // The focus goes back a moment after the panel has gone.
    await expect.poll(() => focused(page)).toBe("Popover");

    await open("Message with undo");
    await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
    await expect(page.getByText("Python is back.")).toBeVisible();
  });

test("a long list is searched, also on the server", async ({ page }) => {
  const country = page.getByRole("button", { name: /^Country/ });
  await country.press("Enter");
  await page.keyboard.type("canad");
  await page.keyboard.press("Enter");
  await expect(country).toContainText("Canada");

  const college = page.getByRole("button", { name: /^Institution/ });
  await college.press("Enter");
  await page.keyboard.type("lakeside");
  await expect(page.getByRole("option", { name: /Lakeside College/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(college).toContainText("Lakeside College");
  await college.press("Enter");
  await page.keyboard.type("Hill School");
  await page.getByRole("option", { name: "Add “Hill School”" }).click();
  await expect(college).toContainText("Hill School");
});

test("a refusal of the server stands at its field", async ({ page }) => {
  await page.getByRole("button", { name: "Join, and be refused" }).click();
  const code = page.getByRole("textbox", { name: "Invite code" });
  await expect(code).toHaveAttribute("aria-invalid", "true");
  await expect(code).toBeFocused();
  await expect(page.getByText("This code has expired. Ask for a new one.")).toBeVisible();
});

test("nothing moves for a person who asked for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Sheet", exact: true }).click();
  const longest = await page.evaluate(() =>
    Math.max(
      ...document
        .getAnimations()
        .filter((one) => one.playState === "running")
        .map((one) => Number(one.effect?.getComputedTiming().duration)),
      0,
    ),
  );
  expect(longest).toBeLessThan(20);
});
