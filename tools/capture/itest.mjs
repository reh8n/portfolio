import { chromium } from 'playwright';
const U = 'http://localhost:4173/';
const b = await chromium.launch();
const ok = (name, cond, extra = '') => console.log(cond ? 'PASS' : 'FAIL', name, extra);
const errs = [];
const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); };

// 1. full intro, then theme, then reload
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage(); watch(p);
  await p.goto(U);
  ok('intro pending at start', await p.evaluate(() => document.documentElement.classList.contains('intro-pending')));
  await p.waitForTimeout(7000);
  ok('intro done', await p.evaluate(() => document.documentElement.classList.contains('intro-done') && !document.documentElement.classList.contains('intro-pending')));
  ok('intro overlay hidden', await p.evaluate(() => getComputedStyle(document.querySelector('.intro')).display === 'none'));
  ok('nav name visible', await p.evaluate(() => getComputedStyle(document.querySelector('.nav-name')).visibility === 'visible'));
  const centre = await p.evaluate(() => { const r = document.querySelector('.nav-name').getBoundingClientRect(); return r.left + r.width / 2; });
  ok('name centred', Math.abs(centre - 720) < 1, centre);
  const navW = await p.evaluate(() => Math.round(document.querySelector('.nav').getBoundingClientRect().width));
  await p.hover('.nav-link[data-page="lab"]'); await p.waitForTimeout(700);
  const c2 = await p.evaluate(() => { const r = document.querySelector('.nav-name').getBoundingClientRect(); return r.left + r.width / 2; });
  ok('name still centred while a label is open', Math.abs(c2 - 720) < 1, c2);
  ok('hover shows the floating label', await p.evaluate(() => getComputedStyle(document.querySelector('.nav-link[data-page="lab"]'), '::after').opacity === '1'));
  ok('nav does not resize on hover', await p.evaluate(() => Math.round(document.querySelector('.nav').getBoundingClientRect().width)) === navW, navW);
  ok('strips built', await p.evaluate(() => document.querySelectorAll('.strip').length) === 144);
  const shown = await p.evaluate(() => [...document.querySelectorAll('.strip')].filter((s) => s.style.display !== 'none').length);
  ok('some strips culled', shown > 20 && shown < 120, shown);
  // drift
  const t1 = await p.evaluate(() => document.querySelector('.strip:not([style*="display: none"])').style.transform);
  await p.mouse.move(700, 880); await p.waitForTimeout(900);
  const t2 = await p.evaluate(() => document.querySelector('.strip:not([style*="display: none"])').style.transform);
  ok('band drifts', t1 !== t2);
  // drag must not navigate
  await p.mouse.move(700, 450); await p.mouse.down(); await p.mouse.move(500, 452, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(400);
  ok('drag does not open a tile', p.url() === U, p.url());
  // theme
  await p.click('.lamp-button'); await p.waitForTimeout(1200);
  ok('dark after click', await p.evaluate(() => document.documentElement.dataset.theme === 'dark' && localStorage.theme === 'dark'));
  ok('lamp label flips', await p.getAttribute('.lamp-button', 'aria-label') === 'Switch to light mode');
  await p.reload(); await p.waitForTimeout(600);
  ok('dark kept, intro plays again on reload', await p.evaluate(() => document.documentElement.dataset.theme === 'dark' && document.documentElement.classList.contains('intro-pending')));
  await p.waitForFunction(() => document.documentElement.classList.contains('intro-done'), null, { timeout: 9000 });
  // plain click opens the tile
  await p.waitForTimeout(3200);
  const hit = await p.evaluate(() => { for (let x = 400; x < 1100; x += 20) { const e = document.elementFromPoint(x, 450); if (e && e.classList.contains('strip') && !e.classList.contains('is-first') && !e.classList.contains('is-last')) return x; } return 640; });
  await p.mouse.move(hit, 450); await p.waitForTimeout(300);
  await Promise.all([p.waitForNavigation({ timeout: 5000 }).catch(() => {}), p.mouse.click(hit, 450)]);
  ok('click opens a project', /projects\.html#|lively\.html|prospector\.html/.test(p.url()), p.url());
  // name link
  await Promise.all([p.waitForURL('**/me.html'), p.click('.nav-name')]); await p.waitForTimeout(400);
  ok('name goes to me', p.url().endsWith('me.html'), p.url());
  ok('me marked current', await p.getAttribute('.nav-name', 'aria-current') === 'page');
  await ctx.close();
}
// 2. skip
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage(); watch(p);
  await p.goto(U); await p.waitForTimeout(700); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  ok('key skips intro', await p.evaluate(() => document.documentElement.classList.contains('intro-done')));
  await p.waitForTimeout(300);
  const r = await p.evaluate(() => { const n = document.querySelector('.nav-name'); return getComputedStyle(n).visibility + ' ' + getComputedStyle(document.querySelector('.nav-link')).opacity; });
  ok('nav shown after skip', r === 'visible 1', r);
  ok('tiles on screen after skip', await p.evaluate(() => [...document.querySelectorAll('.strip')].some((s) => s.style.display !== 'none')));
  // keyboard
  await p.focus('.tile'); await p.keyboard.press('Tab'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900);
  ok('arrow moves focus between tiles', await p.evaluate(() => document.activeElement.classList.contains('tile')));
  await p.screenshot({ path: 't/kbd.png' });
  await ctx.close();
}
// 3. reduced motion, 4. no js
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage(); watch(p); await p.goto(U); await p.waitForTimeout(600);
  ok('reduced motion: no intro', await p.evaluate(() => document.documentElement.classList.contains('intro-skip')));
  const a = await p.evaluate(() => document.querySelector('.strip:not([style*="display: none"])').style.transform); await p.waitForTimeout(700);
  ok('reduced motion: no drift', a === await p.evaluate(() => document.querySelector('.strip:not([style*="display: none"])').style.transform));
  await ctx.close();
  const c2 = await b.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
  const q = await c2.newPage(); await q.goto(U); await q.screenshot({ path: 't/nojs.png' });
  ok('no js: name and tiles visible', await q.isVisible('.nav-name') && await q.isVisible('.tile img'));
  await q.goto(U + 'experience.html'); ok('no js: content visible', await q.evaluate(() => getComputedStyle(document.querySelector('main')).opacity === '1' && document.querySelector('main').getBoundingClientRect().height > 300));
  await q.goto(U + 'projects.html'); ok('no js: all eight projects listed', (await q.locator('.cf-name:visible').count()) === 8 && (await q.locator('.cf-link:visible').count()) >= 7);
  await q.goto(U + 'services.html'); ok('no js: services and prices visible', await q.isVisible('.sv-panel') && (await q.locator('.sv-panel:visible').count()) === 2);
  await q.goto(U + 'me.html'); ok('no js: portrait and about visible', await q.isVisible('h1') && await q.evaluate(() => getComputedStyle(document.querySelector('.me-stick')).filter === 'none'));
  await c2.close();
}
// 5. contact form
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage(); watch(p); await p.goto(U + 'contact.html');
  ok('sent box hidden', !(await p.isVisible('.lt-sent')));
  await p.fill('#lt-name', 'Test Person'); await p.fill('#lt-email', 'test@example.com'); await p.fill('#lt-message', 'Hello');
  await p.click('button[type=submit]'); await p.waitForTimeout(800);
  ok('failure shows message, form stays', (await p.textContent('.form-note')).includes('did not send') && await p.isVisible('form[data-letter]'));
  let body = '';
  await p.route('**/*', (route) => { if (route.request().method() === 'POST') { body = route.request().postData(); route.fulfill({ status: 200, body: 'ok' }); } else route.continue(); });
  await p.click('button[type=submit]'); await p.waitForTimeout(4500);
  ok('success shows thank you', await p.isVisible('.lt-sent') && !(await p.isVisible('form[data-letter]')));
  ok('post body', body.includes('form-name=contact') && body.includes('topic=Website') && body.includes('company-site='), body);
  await ctx.close();
}
// 6. mobile nav fits
{
  for (const w of [320, 360, 390, 768, 1024]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    const p = await ctx.newPage(); watch(p); await p.goto(U + 'experience.html'); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const n = document.querySelector('.nav').getBoundingClientRect(); const l = document.querySelector('.lamp-button').getBoundingClientRect(); return { nl: Math.round(n.left), nr: Math.round(n.right), ll: Math.round(l.left), lt: Math.round(l.top), over: document.documentElement.scrollWidth - innerWidth }; });
    ok('nav fits at ' + w, r.nl >= 0 && r.nr <= w && r.over <= 0, JSON.stringify(r));
    await ctx.close();
  }
}
// 7. failsafes and review fixes
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.route('**/*.woff2', (r) => r.abort());
  await p.goto(U); await p.waitForTimeout(9000);
  ok('font blocked: page still revealed', await p.evaluate(() => !document.documentElement.classList.contains('intro-pending')));
  await ctx.close();
  const c2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const q = await c2.newPage();
  await q.route('**/js/*.js', (r) => r.abort());
  await q.goto(U); await q.waitForTimeout(4600);
  ok('scripts blocked: home revealed', await q.evaluate(() => !document.documentElement.classList.contains('intro-pending') && getComputedStyle(document.querySelector('.nav-name')).visibility === 'visible'));
  await q.goto(U + 'experience.html'); await q.waitForTimeout(4600);
  ok('scripts blocked: content revealed', await q.evaluate(() => getComputedStyle(document.querySelector('main')).opacity === '1' && document.querySelector('main').getBoundingClientRect().height > 300));
  await q.goto(U + 'projects.html'); await q.waitForTimeout(4600);
  ok('scripts blocked: projects listed', (await q.locator('.cf-name:visible').count()) === 8);
  await q.goto(U + 'services.html'); await q.waitForTimeout(4600);
  ok('scripts blocked: services shown', await q.evaluate(() => getComputedStyle(document.querySelector('.sv-panel')).opacity === '1'));
  await q.goto(U + 'me.html'); await q.waitForTimeout(4600);
  ok('scripts blocked: me hero sharp', await q.evaluate(() => getComputedStyle(document.querySelector('.me-stick')).filter === 'none'));
  await c2.close();
  const c3 = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const r = await c3.newPage(); watch(r);
  await r.goto(U);
  await r.waitForFunction(() => document.documentElement.classList.contains('intro-done'), null, { timeout: 9000 });
  await r.waitForTimeout(280);
  const early = await r.evaluate(() => [...document.querySelectorAll('.strip')].filter((s) => s.style.display !== 'none').map((s) => s.getBoundingClientRect().left));
  ok('entrance starts empty or at the right', early.length === 0 || Math.min(...early) > 720, early.length + ' strips, min x ' + Math.round(Math.min(...early)));
  await r.waitForTimeout(3500);
  await r.click('.lamp-button'); await r.waitForTimeout(70);
  const y = await r.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.lamp-button')).transform).m42);
  ok('lamp tugs after intro', Math.abs(y) > 1, y);
  // sticky drag
  const before = await r.evaluate(() => document.querySelector('.stage').classList.contains('is-dragging'));
  await r.mouse.move(700, 450); await r.mouse.down(); await r.mouse.move(702, 860, { steps: 5 }); await r.mouse.up(); await r.mouse.move(400, 450, { steps: 5 });
  ok('no sticky drag', !before && !(await r.evaluate(() => document.querySelector('.stage').classList.contains('is-dragging'))));
  await r.goto(U + 'lively.html'); await r.waitForTimeout(400);
  ok('no eyebrow labels anywhere', await r.evaluate(() => !document.querySelector('.eyebrow')));
  await c3.close();
}
// 8. projects coverflow, services build, me entrance
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage(); watch(p);
  await p.goto(U + 'projects.html#lively'); await p.waitForTimeout(1800);
  ok('projects: carousel live', await p.evaluate(() => !!document.querySelector('.is-live') && document.querySelectorAll('.cf-dot').length === 8));
  ok('projects: hash picks the project', (await p.textContent('.cf-caption')).includes('Lively'));
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900);
  ok('projects: arrow moves on', (await p.textContent('.cf-caption')).includes('GFS Senior Jackets'));
  await p.mouse.move(720, 400); await p.mouse.down(); await p.mouse.move(520, 402, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(1200);
  ok('projects: drag does not open', !(await p.isVisible('.cf-dialog')));
  await p.mouse.click(720, 400); await p.waitForTimeout(1200);
  ok('projects: click opens the centre card', await p.isVisible('.cf-dialog'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(1200);
  ok('projects: escape closes', !(await p.isVisible('.cf-dialog')));
  ok('projects: fits one screen', await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth));

  await p.goto(U + 'services.html'); await p.waitForTimeout(700);
  ok('services: build running', await p.evaluate(() => document.body.classList.contains('sv-building')));
  await p.waitForFunction(() => document.body.classList.contains('sv-built'), null, { timeout: 12000 });
  const box = () => p.evaluate(() => [...document.querySelectorAll('.sv-panel, .sv-panel h2, .sv-reach')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(','); }).join('|'));
  const built = await box();
  ok('services: no cursors left', await p.evaluate(() => document.querySelectorAll('.ag-layer, .ag-cursor').length === 0));
  await p.reload(); await p.waitForTimeout(700);
  ok('services: build runs again on reload', await p.evaluate(() => document.body.classList.contains('sv-building')));
  await p.keyboard.press('Shift'); await p.waitForTimeout(300);
  ok('services: a key skips to the same layout', await p.evaluate(() => document.body.classList.contains('sv-built')) && (await box()) === built);
  ok('services: reach out goes to contact', (await p.getAttribute('.sv-reach', 'href')) === 'contact.html');

  await p.goto(U + 'me.html'); await p.waitForTimeout(400);
  ok('me: entrance running', await p.evaluate(() => document.body.classList.contains('me-entering')));
  await p.waitForFunction(() => !document.body.classList.contains('me-entering'), null, { timeout: 8000 });
  await p.waitForTimeout(300);
  ok('me: hero sharp, nav name kept', await p.evaluate(() => getComputedStyle(document.querySelector('.me-stick')).filter === 'none' && getComputedStyle(document.querySelector('.nav-name')).visibility === 'visible'));
  await p.mouse.wheel(0, 2400); await p.waitForTimeout(900);
  ok('me: about readable after scroll', await p.evaluate(() => { const r = document.querySelector('h1').getBoundingClientRect(); return r.bottom < innerHeight + 2000 && document.documentElement.scrollWidth <= innerWidth; }));
  await ctx.close();
}
// 9. experience: no cursor build, date line, DNA carousel, nav at the bottom, lamp swing
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage(); watch(p);
  await p.goto(U + 'experience.html'); await p.waitForTimeout(600);
  ok('experience: no cursor build', await p.evaluate(() => !window.Agents && !document.body.classList.contains('ag-building') && document.querySelectorAll('.ag-layer, .ag-cursor').length === 0));
  ok('experience: a date per role, newest first, no wrap', await p.evaluate(() => { const t = document.querySelectorAll('.xp-tick').length, c = document.querySelectorAll('.xp-slide').length; return t === c && c >= 8 && /NASA/.test(document.querySelector('.xp-slide.is-current').textContent); }));
  ok('experience: nav at the bottom', await p.evaluate(() => document.querySelector('.nav').getBoundingClientRect().top > innerHeight - 140));
  await p.mouse.move(720, 400); await p.mouse.down(); await p.mouse.move(520, 400, { steps: 6 });
  ok('experience: lamp swings with the carousel', await p.evaluate(() => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('.lamp-button')).transform).m41) > 0.5));
  await p.mouse.up(); await p.waitForTimeout(1500);
  ok('experience: drag does not open', !(await p.isVisible('.xp-dialog')));
  await p.mouse.click(720, 400); await p.waitForTimeout(1200);
  ok('experience: click opens the centre role', await p.isVisible('.xp-dialog'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(1000);
  ok('experience: escape closes', !(await p.isVisible('.xp-dialog')));
  await p.goto(U + 'lab.html'); await p.keyboard.press('Shift'); await p.waitForTimeout(400);
  ok('other pages: nav at the top', await p.evaluate(() => document.querySelector('.nav').getBoundingClientRect().top < 40));
  await p.goto(U + 'projects.html'); await p.keyboard.press('Shift'); await p.waitForTimeout(600);
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(120);
  ok('projects: lamp swings with the carousel', await p.evaluate(() => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('.lamp-button')).transform).m41) > 0.3));
  await ctx.close();
}
// 10. page changes: content slides by nav order, nav holds, cursors only on services
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage(); watch(p);
  await p.goto(U + 'contact.html'); await p.waitForTimeout(400);
  ok('direct load: no slide', await p.evaluate(() => !document.documentElement.hasAttribute('data-enter')));
  await Promise.all([p.waitForURL('**/lab.html'), p.click('.nav a[data-page="lab"]')]);
  ok('contact to lab: comes in from the left', await p.evaluate(() => document.documentElement.getAttribute('data-enter') === 'prev'));
  await p.waitForTimeout(700);
  ok('lab: pill on Lab, content settled', await p.evaluate(() => document.querySelector('.nav [aria-current]').dataset.page === 'lab' && getComputedStyle(document.querySelector('main')).opacity === '1'));
  await Promise.all([p.waitForURL('**/contact.html'), p.click('.nav a[data-page="contact"]')]);
  ok('lab to contact: comes in from the right', await p.evaluate(() => document.documentElement.getAttribute('data-enter') === 'next'));
  await Promise.all([p.waitForURL(U), p.click('.nav a[data-page="home"]')]);
  await p.waitForTimeout(500);
  ok('home from another page: no intro replay', await p.evaluate(() => !document.documentElement.classList.contains('intro-pending') && getComputedStyle(document.querySelector('.stage')).opacity === '1'));
  ok('home: tagline and drag hint gone', await p.evaluate(() => !document.querySelector('.home-line, .home-hint')));
  await p.goBack(); await p.waitForTimeout(500);
  ok('back: content visible', await p.evaluate(() => getComputedStyle(document.querySelector('main')).opacity === '1'));
  for (const page of ['projects', 'me', 'experience', 'lab', 'contact', 'lively', 'prospector']) {
    await p.goto(U + page + '.html'); await p.waitForTimeout(500);
    ok(page + ': no cursors', await p.evaluate(() => !window.Agents && document.querySelectorAll('.ag-layer, .ag-cursor').length === 0));
  }
  await p.goto(U + 'services.html'); await p.waitForTimeout(500);
  ok('services: cursors still build', await p.evaluate(() => !!window.Agents && (document.body.classList.contains('ag-building') || document.body.classList.contains('ag-built'))));
  await ctx.close();
}
console.log('errors:', errs);
await b.close();
