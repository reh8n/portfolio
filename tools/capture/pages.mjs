import { chromium } from 'playwright';
const pages = (process.argv[2] || 'projects,services,experience,lab,me,contact,404').split(',');
const modes = (process.argv[3] || 'd-light,m-light,d-dark').split(',');
const b = await chromium.launch();
for (const mode of modes) {
  const [size, theme] = mode.split('-');
  const ctx = await b.newContext({ viewport: size === 'd' ? { width: 1440, height: 900 } : { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await ctx.addInitScript((t) => { localStorage.setItem('theme', t); sessionStorage.setItem('intro', '1'); }, theme);
  for (const name of pages) {
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') console.log(name, mode, 'console', m.text()); });
    p.on('pageerror', (e) => console.log(name, mode, 'pageerror', e.message));
    p.on('response', (r) => { if (r.status() >= 400) console.log(name, mode, r.status(), r.url()); });
    await p.goto(`http://localhost:4173/${name === 'index' ? '' : name + '.html'}`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(500);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) console.log(name, mode, 'HORIZONTAL OVERFLOW', over);
    await p.screenshot({ path: `t/p-${name}-${mode}.png`, fullPage: true });
    await p.close();
  }
}
await b.close();
