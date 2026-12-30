/** Usage: node preview/screens.mjs <address of the preview> <output folder>. Pictures of every screen. */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const [address, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

/** The company page is the best prospect of the moment. */
const SCREENS = {
  find: "find",
  company: null,
  map: "map",
  near: "near",
  lists: "companies",
  people: "contacts",
  next: "go",
  feedback: "check-in",
  approve: "linkedin",
  instagram: "instagram",
  pipeline: "pipeline",
  performance: "performance",
  report: "news",
  settings: "settings",
  email: "email",
};
const DEVICES = {
  computer: { viewport: { width: 1280, height: 800 } },
  phone: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  },
};
/** Long lists repeat themselves. */
const TALLEST = { computer: 1800, phone: 2000 };

const browser = await chromium.launch({
  args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
await Promise.all(
  Object.entries(DEVICES).map(async ([device, options]) => {
    const page = await browser.newPage({ ...options, deviceScaleFactor: 1 });
    await page.goto(`${address}#find`);
    await page
      .locator("#loading")
      .waitFor({ state: "detached", timeout: 60_000 });
    const best = page.locator("main ol h3 a").first();
    await best.waitFor({ timeout: 60_000 });
    const company = (await best.getAttribute("href")).slice(1);
    for (const [name, hash] of Object.entries(SCREENS)) {
      await page.setViewportSize(options.viewport);
      await page.goto(`${address}#${hash ?? company}`);
      if (name === "find") await best.waitFor();
      await page.waitForTimeout(name === "map" ? 4000 : 900);
      if (name !== "map") {
        const extra = await page.evaluate(() => {
          const main = document.querySelector("main");
          return main.scrollHeight - main.clientHeight;
        });
        const height = Math.min(
          TALLEST[device],
          options.viewport.height + Math.max(0, extra),
        );
        await page.setViewportSize({ ...options.viewport, height });
        await page.waitForTimeout(250);
      }
      await page.screenshot({
        path: `${out}/${name}-${device}.jpg`,
        type: "jpeg",
        quality: 72,
      });
    }
  }),
);
await browser.close();
