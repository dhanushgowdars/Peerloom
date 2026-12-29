// Finding someone, who they are, and what joins people, through the real server.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, newBrowser, noSidewaysScrolling, PASSWORD, test as base } from "./people";

type World = "beginner" | "two_beginners" | "international" | "helper" | "exchange";
type Fixtures = {
  /** Someone in a world of their own, or a sample account, at the start of their community. */
  enter: (as: World | "member" | "organiser" | { name: string; discovery: object[] }, size?: { width: number; height: number }) => Promise<Page>;
};

const test = base.extend<Fixtures>({
  enter: async ({ browser, baseURL }, use) => {
    const faults: string[] = [];
    const pages: Page[] = [];
    await use(async (as, size) => {
      const { page } = await newBrowser(browser, faults, String(as), size && { viewport: size });
      pages.push(page);
      let token = "";
      const send = async (path: string, data?: unknown, method = data ? "POST" : "GET") => {
        const answer = await page.request.fetch(`/api/v1${path}`, {
          method,
          data,
          headers: data
            ? { Origin: baseURL!, "Idempotency-Key": crypto.randomUUID(), "X-CSRF-Token": token }
            : {},
        });
        expect(answer.ok(), `${path}: ${await answer.text()}`).toBe(true);
        const body = await answer.json();
        token = body.csrf_token ?? token;
        return body;
      };
      if (typeof as === "object") {
        await send("/auth/register", {
          display_name: as.name,
          email: `${crypto.randomUUID()}@example.com`,
          password: PASSWORD,
          time_zone: "Asia/Kolkata",
        });
        const space = await send("/spaces", { name: `${as.name}’s club`, time_zone: "Asia/Kolkata" });
        const { items } = await send(`/spaces/${space.id}/skills?limit=100`);
        const skills = as.discovery.map((one) => ({
          target_level: null,
          study_together: false,
          ...one,
          skill_id: items.find((skill: { name: string }) => skill.name === "Python").id,
        }));
        await send(
          "/me/discovery",
          {
            public_name: `${as.name} outside`,
            show: { languages: false, country: false, city: false, institution: false, department: false },
            usual_times: ["1_evening"],
            skills,
          },
          "PUT",
        );
      } else if (as === "member" || as === "organiser") await send("/auth/demo", { role: as });
      else
        await send(
          "/auth/guest",
          await send(`/demo/profile?scenario=${as}&variant=0&time_zone=Asia/Kolkata`),
        );
      const { items } = await send("/spaces");
      await page.goto(`/#/space/${items[0].id}`);
      return page;
    });
    for (const page of pages) await page.context().close();
    expect(faults).toEqual([]);
  },
});

/** The same community, at another page of it. */
const visit = async (page: Page, to: string) => {
  const [start] = /^#\/space\/[^/]+/.exec(new URL(page.url()).hash)!;
  await page.goto(`/${start}/${to}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
};
const picture = (page: Page) => page.getByRole("group", { name: /Choose (one|someone) to see/ });

async function accessible(page: Page, where: string) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((one) => one.finished.catch(() => {}))),
  );
  // The bar around it is the same everywhere, and quality.spec.ts looks at it.
  const { violations } = await new AxeBuilder({ page })
    .include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(
    violations.map((one) => `${one.id}: ${one.nodes.map((n) => n.html.slice(0, 140)).join(" | ")}`),
    where,
  ).toEqual([]);
  await noSidewaysScrolling(page);
}

test("two beginners find each other and go on to agree a time", async ({ enter }) => {
  const page = await enter("two_beginners");
  await visit(page, "find");
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText(
    /You and \w+ (are both new to|both want to learn) Machine learning/,
  );
  await page.getByRole("link", { name: /^Find a time with/ }).click();
  await expect(page).toHaveURL(/\/ask\/[\w-]+\?skill=[\w-]+&kind=together$/);
});

test("the picture and the table show the same person, and the address keeps them", async ({
  enter,
}) => {
  const page = await enter("beginner");
  await visit(page, "find");
  await picture(page).getByRole("button", { name: /^Bao/ }).click();
  const why = page.getByRole("region", { name: "Bao" });
  await expect(why.getByText(/^You could both manage in English/).first()).toBeVisible();
  await page.getByText("Table", { exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: "Bao" });
  await expect(row).toContainText("Learn together");
  await expect(row).toContainText("English, partly");
  await page.reload();
  await expect(page.getByRole("region", { name: "Bao" })).toBeVisible();
  await page.getByRole("button", { name: /^Person/ }).click();
  const names = await page.getByRole("rowheader").allInnerTexts();
  expect(names.map((one) => one.trim())).toEqual(
    names.map((one) => one.trim()).sort((a, b) => a.localeCompare(b)),
  );
});

test("someone beyond the community is asked, answers, and a private space opens", async ({
  enter,
}) => {
  const page = await enter("international");
  await visit(page, "find?reach=beyond");
  await page.getByRole("button", { name: "Ask Lukas to connect" }).click();
  const asking = page.getByRole("dialog");
  await expect(asking).toContainText("would like to learn React from you.");
  await expect(asking).toContainText("the name that the other chose for discovery, their portrait and their time zone");
  await asking.getByRole("button", { name: "Ask Lukas", exact: true }).click();
  await expect(page.getByText("You asked Lukas. They have not answered yet.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Waiting for an answer" })).toBeVisible();
  await page.getByRole("button", { name: "Demo: let Lukas answer" }).first().click();
  await expect(page.getByText("You and Lukas are connected.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask Lukas to connect" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open your space with Lukas" }).click();
  await visit(page, "find");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You and Lukas");
});

test("someone who is asked reads what accepting shows, and accepts", async ({ enter, later }) => {
  const asha = await enter({
    name: "Asha",
    discovery: [{ direction: "learn", level: 0, target_level: 1 }],
  });
  const chen = await enter({ name: "Chen", discovery: [{ direction: "teach", level: 3 }] });
  await later(25); // Only accounts that are a day old can ask.
  await visit(asha, "find?reach=beyond");
  await asha.getByRole("button", { name: "Ask Chen to connect" }).click();
  await asha.getByRole("dialog").getByRole("button", { name: "Ask Chen", exact: true }).click();
  await expect(asha.getByText(/They have not answered yet/)).toBeVisible();
  await visit(chen, "find?reach=beyond");
  const asked = chen.getByRole("list", { name: "People who ask to connect" });
  await expect(asked).toContainText("Asha outside would like to learn Python from you.");
  await asked.getByRole("button", { name: "Accept" }).click();
  await expect(chen.getByRole("dialog")).toContainText(
    "Your portrait and your time zone become visible to Asha.",
  );
  await chen.getByRole("dialog").getByRole("button", { name: "Accept" }).click();
  await expect(chen.getByText("Accepted. You and Asha have a space of your own.")).toBeVisible();
  await expect(chen.getByRole("heading", { name: "Your private spaces" })).toBeVisible();
});

test("without discovery, the page says what would be shown and where to choose it", async ({
  enter,
}) => {
  const page = await enter("member");
  await visit(page, "find?reach=beyond");
  await expect(page.getByRole("heading", { name: "They would never see" })).toBeVisible();
  await page.getByRole("link", { name: "Choose what to show" }).click();
  await expect(page).toHaveURL(/#\/settings\/privacy$/);
});

test("someone who only teaches is led on from the empty page", async ({ enter }) => {
  const page = await enter("helper");
  await visit(page, "find");
  await expect(page.getByRole("heading", { name: "What would you like to learn?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "See who you can help" })).toBeVisible();
  await page.getByRole("link", { name: "Choose something else" }).click();
  await expect(page).toHaveURL(/\/profile$/);
});

test("a person can be reported and blocked, and is then no longer suggested", async ({ enter }) => {
  const page = await enter("beginner");
  await visit(page, "find");
  await picture(page).getByRole("button", { name: /^Bao/ }).click();
  await page.getByRole("link", { name: "More about Bao" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bao" })).toBeVisible();
  await page.getByRole("button", { name: "Block Bao" }).click();
  await expect(page.getByRole("dialog")).toContainText("Bao stays in the list of members");
  await page.getByRole("button", { name: "Go back" }).click();
  await page.getByRole("button", { name: "Report Bao" }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("button", { name: "Report and block" }).click();
  await expect(form.getByRole("group", { name: "What is wrong?" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await form.getByText("They are rude, or bother me").click();
  await form.getByRole("button", { name: "Report and block" }).click();
  await expect(page.getByText("Reported and blocked Bao.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Discover learning partners" })).toBeVisible();
  await visit(page, "find?view=table");
  await expect(page.getByRole("row").filter({ hasText: "Rania" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Bao" })).toHaveCount(0);
});

test("connections are a list for many people, and answer two questions", async ({ enter }) => {
  const page = await enter("exchange");
  await visit(page, "connections?lens=help_others");
  const row = page.getByRole("button", { name: /^Carlos/ });
  await expect(row).toContainText("You can teach Carlos Python");
  await expect(row).toContainText("You could swap");
  await page.getByText("Graph", { exact: true }).click();
  await expect(page.getByText(/^Showing 16 of \d+ people$/)).toBeVisible();
  await expect(picture(page).getByRole("button", { name: /^Carlos/ })).toHaveAccessibleName(
    /You can teach Carlos Python, you could swap/,
  );
  await page.getByRole("button", { name: /^Person or skill/ }).click();
  await page.getByRole("option", { name: "Carlos" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: /^M?You/ }).last()).toBeVisible();
  await expect(page.getByRole("status").getByRole("link", { name: "Carlos" })).toBeVisible();
  await page.getByRole("button", { name: /^Skill/ }).click();
  await page.getByRole("option", { name: "Git", exact: true }).click();
  await page.getByRole("button", { name: "Show what would change" }).click();
  await expect(page.getByText(/you could help$/)).toBeVisible();
});

test("an organiser reads what removing someone does before it happens", async ({ enter }) => {
  const page = await enter("organiser");
  await visit(page, "find");
  await page.getByRole("link", { name: "More about Sara" }).click();
  await page.getByRole("button", { name: "Remove Sara" }).click();
  await expect(page.getByRole("dialog")).toContainText("they need a new invite");
  await page.getByRole("button", { name: "Go back" }).click();
  await expect(page.getByRole("button", { name: "Make Sara an organiser" })).toBeVisible();
});

test("with the keyboard alone: choose someone, and go on to agree a time", async ({ enter }) => {
  const page = await enter("beginner");
  await visit(page, "find");
  const reach = async (name: RegExp) => {
    for (let n = 0; n < 60; n++) {
      await page.keyboard.press("Tab");
      const on = page.locator(":focus");
      if (name.test((await on.innerText().catch(() => "")).trim())) {
        const outline = await on.evaluate((one) => getComputedStyle(one).outlineStyle);
        expect(outline, "the focus can be seen").not.toBe("none");
        return;
      }
    }
    throw new Error(`Tab never reached ${name}`);
  };
  await reach(/^Bao/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Bao" })).toBeVisible();
  await reach(/^Find a time with Bao/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/ask\/.+kind=together$/);
});

for (const [name, size] of [
  ["a desk", { width: 1366, height: 768 }],
  ["a small phone", { width: 360, height: 800 }],
] as const)
  test(`every screen is accessible on ${name}`, async ({ enter }) => {
    const page = await enter("international", size);
    for (const to of [
      "find",
      "find?view=table",
      "find?kind=together",
      "find?reach=beyond",
      "find?reach=beyond&view=table",
      "connections",
      "connections?lens=help_others&view=list",
      "connections?lens=help_others&view=picture",
      "connections?lens=completed",
    ]) {
      await visit(page, to);
      await accessible(page, to);
    }
    await visit(page, "find");
    await page.getByRole("link", { name: /^More about/ }).click();
    await expect(page.getByRole("button", { name: /^Block/ })).toBeVisible();
    await accessible(page, "a member");
    await page.getByRole("button", { name: /^Report/ }).click();
    await accessible(page, "the report");
    await visit(page, "find?reach=beyond");
    await page.getByRole("link", { name: /^See what/ }).click();
    await expect(page.getByRole("button", { name: /^Block/ })).toBeVisible();
    await accessible(page, "someone from outside");
  });
