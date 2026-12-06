// "After" videos: the new home intro, a drag, the theme switch, then a tour of the pages.
import { chromium, devices } from 'playwright';
import { mkdirSync, renameSync } from 'node:fs';
const URL = process.argv[2] || 'http://localhost:4173/';
mkdirSync('after', { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const presets = [
  { name: 'desktop-1440', viewport: { width: 1440, height: 900 } },
  { name: 'mobile-390', ...devices['iPhone 14'], viewport: { width: 390, height: 844 } },
];
const b = await chromium.launch();
for (const { name, defaultBrowserType, ...opts } of presets) {
  const ctx = await b.newContext({ ...opts, recordVideo: { dir: 'after/_tmp', size: opts.viewport } });
  const p = await ctx.newPage();
  const { width: W, height: H } = opts.viewport;
  await p.goto(URL, { waitUntil: 'load' });
  await sleep(8500);                                   // the whole opening sequence
  if (!opts.hasTouch) {
    await p.mouse.move(W * 0.7, H * 0.5); await p.mouse.down();
    await p.mouse.move(W * 0.25, H * 0.5, { steps: 30 }); await p.mouse.up();
    await sleep(2200);
    await p.hover('.nav-link[data-page="projects"]'); await sleep(700);
    await p.hover('.nav-link[data-page="lab"]'); await sleep(700);
    await p.mouse.move(W * 0.5, H * 0.92);
  } else { await sleep(2500); }
  await p.click('.lamp-button'); await sleep(2200);
  await p.click('.lamp-button'); await sleep(1600);
  for (const page of ['projects', 'services', 'experience', 'lab', 'me', 'contact']) {
    await p.click(page === 'me' ? '.nav-name' : `.nav-link[data-page="${page}"]`);
    await p.waitForLoadState('load'); await sleep(900);
    const total = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (let y = 0; y < total; y += 22) { await p.evaluate((v) => window.scrollTo(0, v), y); await sleep(12); }
    await sleep(500);
    await p.evaluate(() => window.scrollTo(0, 0)); await sleep(350);
  }
  await p.click('.nav-link[data-page="home"]'); await sleep(2500);
  const v = p.video(); await ctx.close(); renameSync(await v.path(), `after/${name}.webm`);
  console.log('recorded', name);
}
await b.close();
