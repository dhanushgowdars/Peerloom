// Pictures of a page at the five sizes that count. Start the API and Vite first (BUILDING.md).
//
//   node tests/shots.mjs <route> <folder> [--as guest|demo|organiser|new|nobody]
//                       [--scenario beginner|mentor|exchange|two_beginners|international|helper] [--url http://…] [--full]
//   node tests/shots.mjs S/progress /tmp/shots              the sample club, as Asha
//   node tests/shots.mjs '#/register' /tmp/shots --as nobody
//   node tests/shots.mjs /kit/ /tmp/shots --as nobody --full
//
// "S" stands for the first space of the person. It also says when a page has an error in the
// console, scrolls sideways, or has a serious fault for axe.
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

const SIZES = [
  [1534, 729],
  [1440, 900],
  [1366, 768],
  [390, 844],
  [360, 800],
];
const options = process.argv.slice(2);
const option = (name, fallback) => {
  const at = options.indexOf(name);
  return at < 0 ? fallback : options.splice(at, 2)[1];
};
const url = option("--url", process.env.PEERLOOM_WEB ?? "http://localhost:5201");
const as = option("--as", "demo");
const scenario = option("--scenario", "beginner");
const full = options.includes("--full");
const [route = "S", folder = "shots"] = options.filter((one) => one !== "--full");
mkdirSync(folder, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium",
});
const first = await browser.newContext();
const api = async (path, data) => {
  const answer = await first.request.fetch(`${url}/api/v1${path}`, {
    method: data ? "POST" : "GET",
    data,
    headers: data ? { Origin: url, "Idempotency-Key": crypto.randomUUID() } : {},
  });
  if (!answer.ok()) throw new Error(`${path}: ${answer.status()} ${await answer.text()}`);
  return answer.json();
};
let space = "";
if (as === "new")
  await api("/auth/register", {
    display_name: "Tara Iyer",
    email: `${crypto.randomUUID()}@example.com`,
    password: "correct horse battery",
    time_zone: "Asia/Kolkata",
  });
else if (as === "guest")
  await api(
    "/auth/guest",
    await api(`/demo/profile?scenario=${scenario}&variant=0&time_zone=Asia/Kolkata`),
  );
else if (as !== "nobody") await api("/auth/demo", { role: as === "organiser" ? as : "member" });
if (as !== "nobody") space = (await api("/spaces")).items[0]?.id ?? "";
const storageState = await first.storageState();

const address = route.startsWith("/")
  ? `${url}${route}`
  : `${url}/#/${route.replace(/^#\/?/, "").replace(/^S(?=\/|\?|$)/, `space/${space}`)}`;
const name = route.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "start";

for (const [width, height] of SIZES) {
  const phone = width < 720;
  const context = await browser.newContext({
    storageState,
    viewport: { width, height },
    isMobile: phone,
    hasTouch: phone,
    locale: "en-GB",
    timezoneId: "Asia/Kolkata",
  });
  const page = await context.newPage();
  const faults = [];
  page.on("pageerror", (error) => faults.push(error.message));
  page.on("response", (one) => {
    // Nobody is signed in on the first pages, and the server says so.
    if (one.status() > 399 && !(one.status() === 401 && one.url().endsWith("/me")))
      faults.push(`${one.status()} ${one.url()}`);
  });
  page.on("console", (one) => {
    if (one.type() === "error" && !one.text().startsWith("Failed to load")) faults.push(one.text());
  });
  await page.goto(address);
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
  if (full) {
    // Pictures that load only when they come into view.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
        scrollTo(0, y);
        await new Promise((done) => setTimeout(done, 40));
      }
      scrollTo(0, 0);
    });
    await page.waitForLoadState("networkidle");
  }
  const file = `${folder}/${name}-${width}x${height}.png`;
  await page.screenshot({ path: file, fullPage: full });
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (extra > 0) faults.push(`scrolls sideways by ${extra} pixels`);
  const { violations } = await new AxeBuilder({ page }).analyze();
  for (const one of violations)
    if (["serious", "critical"].includes(one.impact))
      faults.push(`axe ${one.id}: ${one.nodes.map((node) => node.target).slice(0, 4).join(" | ")}`);
  console.log(file, faults.length ? `\n  ${[...new Set(faults)].join("\n  ")}` : "ok");
  await context.close();
}
await browser.close();
