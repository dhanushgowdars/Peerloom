// The two design concepts in "concepts/". They wait for the owner's choice, and use the real API.
import AxeBuilder from "@axe-core/playwright";
import { expect, newBrowser, noSidewaysScrolling, test } from "./people";

const PAGES = ["landing", "home", "find", "schedule"];
const SIZES = [
  { width: 1534, height: 729 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

for (const { width, height } of SIZES)
  test(`the concepts are accessible at ${width} by ${height}`, async ({ browser }) => {
    const faults: string[] = [];
    const phone = width < 700;
    const visitor = await newBrowser(browser, faults, "Visitor", {
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
    });
    const { page } = visitor;
    for (const concept of ["a", "b"])
      for (const name of PAGES) {
        await page.goto(`/concepts/#/${concept}/${name}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await noSidewaysScrolling(page);
        await page.evaluate(() =>
          Promise.all(document.getAnimations().map((one) => one.finished.catch(() => {}))),
        );
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
          .analyze();
        const found = violations
          .filter((one) => ["serious", "critical"].includes(one.impact ?? ""))
          .map((one) => `${one.id}: ${one.nodes.map((n) => n.html.slice(0, 160)).join(" | ")}`);
        expect(found, `${concept} ${name}`).toEqual([]);
      }
  });

test("both concepts send a real request, and the picture has a list with the same facts", async ({
  browser,
}) => {
  const { page } = await newBrowser(browser, [], "Visitor", {
    viewport: { width: 1440, height: 900 },
  });
  await page.goto("/concepts/#/a/find");
  await page.getByRole("button", { name: /^Chen/ }).click();
  await expect(page.getByRole("heading", { name: "Chen can teach you Python" })).toBeVisible();
  await page.getByRole("radio", { name: "List" }).click();
  await expect(page.getByRole("heading", { name: "Chen" })).toBeVisible();
  await expect(page.getByText("2 levels above you, by their own account").first()).toBeVisible();

  await page.getByRole("link", { name: "Find a time with Chen" }).click();
  await page.getByRole("button", { name: "Ask Chen" }).click();
  await expect(page.getByRole("heading", { name: "Chen has your request" })).toBeVisible();

  await page.goto("/concepts/#/b/schedule");
  await page.getByRole("radio", { name: "Swap for SQL" }).click();
  await page.getByRole("button", { name: "Propose this swap" }).click();
  await expect(page.getByRole("heading", { name: "Ben has your swap" })).toBeVisible();
  await page.getByRole("link", { name: "Back to my week" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("on a phone, concept B opens a person over the page and gives the focus back", async ({
  browser,
}) => {
  const { page } = await newBrowser(browser, [], "Visitor", {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await page.goto("/concepts/#/b/find");
  const chen = page.getByRole("button", { name: "Chen" });
  await chen.click();
  await expect(page.getByRole("dialog", { name: "Chen" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(chen).toBeFocused();
});
