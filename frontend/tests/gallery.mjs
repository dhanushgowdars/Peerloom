// Every screen at the five sizes that count, seen by a guest, a new person and an organiser. It
// also says when a page has an error, scrolls sideways or has a serious fault for axe.
//
//   PEERLOOM_WEB=http://127.0.0.1:5173 node tests/gallery.mjs <folder> [names, with commas]
//
// Start the API in demo mode first (BUILDING.md). Everyone in the pictures is invented.
// "resources-search" shows invented results with backend/tests/browser_server.py, and otherwise
// how the page looks without a key.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

const [folder = "gallery", only = ""] = process.argv.slice(2);
const url = process.env.PEERLOOM_WEB ?? "http://127.0.0.1:5173";
const SIZES = [[1534, 729], [1440, 900], [1366, 768], [390, 844], [360, 800]];
const ZONE = "Asia/Kolkata";
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch();

/** A signed-in person: how to ask the API, and the state for new windows. */
async function person(kind) {
  const context = await browser.newContext();
  let token = "";
  const api = async (path, data, method = data ? "POST" : "GET") => {
    const answer = await context.request.fetch(`${url}/api/v1${path}`, {
      method,
      data,
      headers: data
        ? { Origin: url, "Idempotency-Key": crypto.randomUUID(), "X-CSRF-Token": token }
        : {},
    });
    if (!answer.ok()) throw new Error(`${path}: ${answer.status()} ${await answer.text()}`);
    return answer.status() === 204 ? null : answer.json();
  };
  let made = {};
  if (kind === "new")
    made = await api("/auth/register", {
      display_name: "Tara Iyer",
      email: `${crypto.randomUUID()}@example.com`,
      password: "correct horse battery",
      time_zone: ZONE,
    });
  else if (kind === "organiser") made = await api("/auth/demo", { role: "organiser" });
  else if (kind !== "nobody")
    made = await api(
      "/auth/guest",
      await api(`/demo/profile?scenario=${kind}&variant=0&time_zone=${ZONE}`),
    );
  token = made.csrf_token ?? "";
  const space = kind === "nobody" ? null : (await api("/spaces")).items[0];
  return { api, space, state: await context.storageState() };
}

const inSpace = (rest) => (who) => `#/space/${who.space.id}${rest}`;
const session = (when, status) => async (who) => {
  const all = await who.api(`/spaces/${who.space.id}/sessions?when=${when}&limit=100`);
  const one = all.items.find((item) => item.status === status);
  return `#/space/${who.space.id}/sessions/${one.id}`;
};
const suggested = (place) => async (who) => {
  const { items } = await who.api(`/spaces/${who.space.id}/suggestions?relationship=any`);
  const { person: member, taught: skill, relationship } = items[0];
  const kind = relationship === "learn_together" || relationship === "together" ? "&kind=together" : "";
  return `#/space/${who.space.id}/${place}/${member.id}${place === "ask" ? `?skill=${skill.id}${kind}` : ""}`;
};

const joined = async (who) => {
  await who.api(`/spaces/${who.space.id}/leaderboard/me`, { joined: true }, "PUT");
  return `#/space/${who.space.id}/progress`;
};

// The last part, when there is one, is what the picture starts with.
const PAGES = [
  ["landing", "nobody", "#/"],
  ["guest-entry", "nobody", "#/demo"],
  ["how-it-works", "nobody", "#/how-it-works"],
  ["sign-in", "nobody", "#/sign-in"],
  ["register", "nobody", "#/register"],
  ["privacy", "nobody", "#/privacy"],
  ["missing", "nobody", "#/nothing-here"],
  ["welcome-community", "new", "#/welcome"],
  ["communities", "new", "#/communities"],
  ["welcome-learn", "beginner", "#/welcome/learn"],
  ["welcome-time", "beginner", "#/welcome/time"],
  ["welcome-languages", "beginner", "#/welcome/languages"],
  ["welcome-how", "beginner", "#/welcome/how"],
  ["welcome-studies", "beginner", "#/welcome/studies"],
  ["welcome-teach", "beginner", "#/welcome/teach"],
  ["welcome-portrait", "beginner", "#/welcome/portrait"],
  ["home", "mentor", inSpace("")],
  ["discover", "two_beginners", inSpace("/find")],
  ["discover-table", "two_beginners", inSpace("/find?view=table")],
  ["discover-swap", "exchange", inSpace("/find")],
  ["discover-beyond", "international", inSpace("/find?reach=beyond")],
  ["person", "exchange", suggested("people")],
  ["ask-together", "two_beginners", suggested("ask")],
  ["ask-teacher", "mentor", suggested("ask")],
  ["sessions", "mentor", inSpace("/sessions")],
  ["sessions-week", "mentor", inSpace("/sessions?view=week")],
  ["sessions-requests", "mentor", inSpace("/sessions?show=requests")],
  ["session-agreed", "mentor", session("upcoming", "confirmed")],
  ["session-done", "mentor", session("past", "completed")],
  ["session-confirm", "mentor", session("past", "confirmed")],
  ["connections", "two_beginners", inSpace("/connections")],
  ["progress", "helper", inSpace("/progress")],
  ["leaderboard", "helper", joined, ".progress-board"],
  ["resources", "beginner", inSpace("/resources")],
  ["shared-path", "two_beginners", inSpace("/resources?path=python-together")],
  ["resources-search", "beginner", inSpace("/resources?q=bread+baking&level=beginner")],
  ["youtube-results", "beginner", inSpace("/resources?q=bread+baking&level=beginner"), ".resources-youtube"],
  ["profile", "exchange", inSpace("/profile")],
  ["community", "mentor", inSpace("/community")],
  ["community-skills", "organiser", inSpace("/community/skills")],
  ["community-invites", "organiser", inSpace("/community/invites")],
  ["community-settings", "organiser", inSpace("/community/settings")],
  ["settings", "beginner", "#/settings"],
  ["settings-privacy", "international", "#/settings/privacy"],
  ["settings-delete", "new", "#/settings/delete"],
];

const people = {};
let faulty = 0;
for (const [name, kind, where, from] of PAGES) {
  if (only && !only.split(",").includes(name)) continue;
  const who = (people[kind] ??= await person(kind));
  const address = typeof where === "string" ? where : await where(who);
  for (const [width, height] of SIZES) {
    const phone = width < 720;
    const context = await browser.newContext({
      storageState: who.state,
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
      locale: "en-GB",
      timezoneId: ZONE,
    });
    // Nothing is loaded from outside, so a drawn picture stands for those of videos.
    await context.route("https://i.ytimg.com/**", (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><path fill="#cfdcff" d="M0 0h320v180H0z"/><circle cx="160" cy="90" r="34" fill="#fff"/><path fill="#1a1433" d="m150 72 28 18-28 18z"/></svg>',
      }),
    );
    const page = await context.newPage();
    const faults = [];
    page.on("pageerror", (error) => faults.push(error.message));
    page.on("response", (one) => {
      // Nobody is signed in on the first pages, and the server says so.
      if (one.status() > 399 && !(one.status() === 401 && one.url().endsWith("/me")))
        faults.push(`${one.status()} ${one.url()}`);
    });
    try {
      await page.goto(`${url}/${address}`);
      await page.getByRole("heading", { level: 1 }).first().waitFor({ timeout: 8000 });
      await page.waitForLoadState("networkidle");
      if (from) await page.locator(from).evaluate((it) => it.closest("section").scrollIntoView({ behavior: "instant" }));
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${folder}/${name}-${width}x${height}.png` });
      const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (extra > 0) faults.push(`scrolls sideways by ${extra} pixels`);
      const { violations } = await new AxeBuilder({ page }).analyze();
      for (const one of violations)
        if (["serious", "critical"].includes(one.impact))
          faults.push(`axe ${one.id}: ${one.nodes.map((node) => node.target).slice(0, 4).join(" | ")}`);
    } catch (error) {
      faults.push(String(error).split("\n")[0]);
    }
    if (faults.length) {
      faulty++;
      console.log(`${name} ${width}x${height}\n  ${[...new Set(faults)].join("\n  ")}`);
    }
    await context.close();
  }
}
console.log(faulty ? `${faulty} pictures with a fault` : "No faults");
await browser.close();
process.exitCode = faulty ? 1 : 0;
