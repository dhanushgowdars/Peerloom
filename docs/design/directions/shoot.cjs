// Repeat the screenshots: node docs/design/directions/shoot.cjs   (needs Playwright and Chromium)
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch();
  for (const file of ["a-warp-and-weft", "b-lines"])
    for (const screen of ["landing", "home", "find"])
      for (const [name, width, height] of [["desktop", 1440, 900], ["phone", 390, 844]]) {
        const page = await browser.newPage({ viewport: { width, height } });
        await page.goto(`file://${__dirname}/${file}.html?screen=${screen}`);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${__dirname}/screenshots/${file}-${screen}-${name}.png` });
        await page.close();
      }
  await browser.close();
})();
