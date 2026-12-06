// Records "before" videos of the live portfolio: load + intro, slow scroll to bottom, hold.
import { chromium, devices } from 'playwright';
import { mkdirSync, renameSync } from 'node:fs';

const URL = 'https://rehan-ali-labs.org/';
const OUT = 'before';
mkdirSync(OUT, { recursive: true });

const presets = [
  { name: 'desktop-1440', viewport: { width: 1440, height: 900 } },
  { name: 'mobile-390', viewport: { width: 390, height: 844 }, ...devices['iPhone 14'], defaultBrowserType: undefined },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
for (const p of presets) {
  const { name, defaultBrowserType, ...opts } = p;
  const ctx = await browser.newContext({
    ...opts,
    recordVideo: { dir: `${OUT}/_tmp`, size: opts.viewport },
  });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: 'networkidle' });
  await sleep(4000); // let intro animations play

  const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const step = 6; // px per frame-ish tick, smooth
  for (let y = 0; y < total; y += step) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await sleep(16);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await sleep(2500);

  const video = page.video();
  await ctx.close();
  const src = await video.path();
  renameSync(src, `${OUT}/${name}.webm`);
  console.log(name, 'scroll px', total);
}
await browser.close();
