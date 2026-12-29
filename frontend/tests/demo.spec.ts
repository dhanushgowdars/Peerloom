// The five minutes in docs/DEMO.md, with nothing typed. If a name of a button changes, change it
// there too.
import { expect, test } from "@playwright/test";

test("the five-minute demonstration, without typing", async ({ page }) => {
  test.setTimeout(120_000);
  const faults: string[] = [];
  page.on("pageerror", (error) => faults.push(error.message));
  const press = (name: string | RegExp) => page.getByRole("button", { name }).first().click();
  const tab = (name: string | RegExp) =>
    page.getByRole("navigation", { name: "Main" }).getByRole("link", { name }).click();
  const began = Date.now();

  // 1 and 2. Inside, as someone who can swap
  await page.goto("/");
  await page.getByRole("link", { name: "Try as guest" }).first().click();
  await page.getByRole("radio", { name: "Swapping skills" }).check({ force: true });
  await press(/^Enter as /);
  await expect(page.getByText("Sample. Everyone here is invented.")).toBeVisible();

  // 3. Who fits, and why
  await tab(/^Discover/);
  await expect(page.getByRole("heading", { name: /^You and .+ could swap/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Why / })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("%");

  // 4 and 5. A swap is proposed, and the invented person answers
  await page.getByRole("link", { name: "Propose a swap" }).click();
  await press(/^Propose /);
  await expect(page.getByText("Nothing is booked yet.")).toBeVisible();
  expect(Date.now() - began).toBeLessThan(60_000); // C28: a request within a minute
  await press(/^Demo: let .+ answer$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/booked|agreed/i);

  // 6. A session that has ended counts when both say so
  await tab(/^Sessions/);
  await page.getByRole("link", { name: "Answer" }).first().click();
  await page.getByRole("radio", { name: /^Yes/ }).check({ force: true });
  await press("Save my answer");
  const done = page.getByText("Took place", { exact: true });
  const demo = page.getByRole("button", { name: /^Demo: let .+ answer$/ });
  await expect(demo.or(done).first()).toBeVisible();
  if (await demo.isVisible()) await demo.click();
  await expect(done).toBeVisible();

  // 7. Progress
  await tab(/^Progress/);
  await expect(page.getByRole("heading", { name: /\d+ XP$/ })).toBeVisible();
  await expect(page.getByText(/XP shows effort, not skill/)).toBeVisible();

  // 8. Everything again as it was
  await press("Reset demo");
  await expect(page.getByText("The demo is as it was at the start.")).toBeVisible();

  // 9. Someone in another country, who has to agree first
  await page.goto("/#/demo?as=international");
  await press(/^Enter as /);
  const again = page.getByRole("dialog");
  if (await again.isVisible().catch(() => false)) await again.getByRole("button").first().click();
  await tab(/^Discover/);
  await page.getByRole("radio", { name: "Global discovery" }).check({ force: true });
  await press(/^Ask .+ to connect$/);
  await page.getByRole("dialog").getByRole("button", { name: /^Ask / }).click();
  await press(/^Demo: let .+ answer$/);
  await expect(page.getByText(/^You and .+ are connected\.$/)).toBeVisible();
  expect(faults).toEqual([]);
});
