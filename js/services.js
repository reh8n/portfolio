/*
 * Services page: the price lines, the cards that open in place, and the build.
 *
 * The build: four agent cursors put the two panels together in about six seconds. The
 * cursors, selections, carets and the clock are the shared engine in js/agents.js; this file
 * is only the timeline. The markup underneath is the finished page the whole time; the show
 * only hides parts of it with opacity, transforms and clip-paths, none of which move the layout.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var body = document.body;
  var main = document.querySelector('.sv');
  if (!main) return;

  /* ---------- prices: read from the data-price-* attributes at the top of the page ---------- */

  [].forEach.call(main.querySelectorAll('.sv-price[data-for]'), function (el) {
    var value = main.getAttribute('data-price-' + el.getAttribute('data-for'));
    if (value && value.trim()) el.textContent = value.trim();
  });

  /* ---------- service cards open in place ---------- */

  var rows = [].slice.call(main.querySelectorAll('.sv-row'));
  main.classList.add('sv-toggles');     // without this class (no script) every card stays open
  function reduced() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function setOpen(button, open) { button.setAttribute('aria-expanded', open ? 'true' : 'false'); }
  rows.forEach(function (button) {
    button.addEventListener('click', function () {
      var open = button.getAttribute('aria-expanded') !== 'true';
      setOpen(button, open);
      // The two panels fill the first screen exactly, so an opened card grows the page
      // downwards. Once it has opened, bring its foot into view if it went past the screen.
      if (open) {
        var item = button.closest('.sv-item');
        setTimeout(function () {
          var r = item.getBoundingClientRect();
          var over = r.bottom + 16 - window.innerHeight;
          if (over > 0) window.scrollBy({ top: Math.min(over, r.top - 90), behavior: reduced() ? 'auto' : 'smooth' });
        }, 520);
      }
    });
  });
  // services.html#ai and friends open that card.
  function openFromHash() {
    var id = '';
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { return false; }
    var item = id && document.getElementById(id);
    if (!item || !item.classList.contains('sv-item')) return false;
    setOpen(item.querySelector('.sv-row'), true);
    return true;
  }
  var linked = openFromHash();
  window.addEventListener('hashchange', openFromHash);

  /* ---------- the build ---------- */

  var board = main.querySelector('.sv-board');
  // No engine (js/agents.js blocked), no board, or a visitor who arrived on a card: the page as it is.
  if (!window.Agents || !board) {
    body.classList.add('sv-built', 'ag-built');
    return;
  }

  var E = window.Agents.ease;
  var clamp01 = E.clamp01, prog = E.prog, out = E.out;

  window.Agents.show({
    alias: 'sv',
    skip: linked,
    plan: plan
  });

  function plan(s) {
    var vw = s.vw, vh = s.vh;
    var left = main.querySelector('.sv-left');
    var right = main.querySelector('.sv-right');
    var titleL = left.querySelector('.sv-title');
    var titleR = right.querySelector('.sv-title');
    var items = [].slice.call(left.querySelectorAll('.sv-item'));
    var lines = [].slice.call(right.querySelectorAll('.sv-line'));
    var note = right.querySelector('.sv-note');
    var reach = right.querySelector('.sv-reach');
    var box = s.box, glyphs = s.glyphs, textStart = s.textStart;

    // Measure everything first, while the page is still exactly in its finished layout.
    var L = box(left), R = box(right);
    var radius = parseFloat(getComputedStyle(left).borderTopLeftRadius) || 28;
    var cardRadius = items[0] ? parseFloat(getComputedStyle(items[0]).borderTopLeftRadius) || 20 : 20;
    var tL = box(titleL), gL = glyphs(titleL);
    var tR = box(titleR), gR = glyphs(titleR);
    var cards = items.map(function (item) {
      var name = item.querySelector('.sv-name'), sum = item.querySelector('.sv-sum');
      return {
        el: item, b: box(item),
        num: item.querySelector('.sv-num'), plus: item.querySelector('.sv-plus'),
        name: name, nb: box(name), ng: glyphs(name),
        sum: sum, sb: box(sum), sg: glyphs(sum)
      };
    });
    var prices = lines.map(function (line) {
      var name = line.querySelector('.sv-line-name'), price = line.querySelector('.sv-price');
      return {
        row: line, name: name, nb: box(name), ng: glyphs(name),
        dots: line.querySelector('.sv-dots'),
        price: price, pb: box(price), pg: glyphs(price)
      };
    });
    var noteB = box(note), noteG = glyphs(note);
    var RB = box(reach);

    var offL = s.offL, offR = s.offR;
    var floor = Math.min(vh, L.y + L.h) - 40;     // lowest point still on screen

    var layout = s.agent('Layout');
    var copy = s.agent('Copy');
    var pricing = s.agent('Pricing');
    var polish = s.agent('Polish');

    /* ---------- Layout: drags out the left panel, then the four cards ---------- */

    layout.at(0, offL, L.y + Math.min(L.h, vh) * .42);
    layout.at(380, L.x, L.y);
    layout.at(1100, L.x + L.w, L.y + L.h, { drag: true });
    s.marquee(left, layout, { box: L, radius: radius, from: { x: L.x, y: L.y }, to: { x: L.x + L.w, y: L.y + L.h }, t0: 380, t1: 1100, keep: 380, move: false });
    layout.hold(1160);
    var cardEnd = 0;
    cards.forEach(function (c, i) {
      var t = 1260 + i * 330;
      var tl = { x: c.b.x, y: c.b.y }, brc = { x: c.b.x + c.b.w, y: c.b.y + c.b.h };
      var from = i % 2 ? brc : tl, to = i % 2 ? tl : brc;
      layout.at(t, from.x, from.y, { bend: .12 });
      layout.at(t + 230, to.x, to.y, { drag: true });
      s.marquee(c.el, layout, { box: c.b, radius: cardRadius, from: from, to: to, t0: t, t1: t + 230, keep: 260, move: false });
      cardEnd = t + 230;
    });
    layout.hold(cardEnd + 200);
    layout.at(cardEnd + 700, L.x + L.w * .3, Math.min(floor, L.y + L.h - 30));
    layout.leave(cardEnd + 900, cardEnd + 1500, offL);

    /* ---------- Copy: types the Services title, then each card's name and summary ---------- */

    var hs = textStart(tL, gL);
    copy.at(480, offL, floor);
    copy.at(1120, hs.x - 4, hs.y + 6);
    copy.down(1120, 1190);
    s.type(titleL, copy, { box: tL, glyphs: gL, t0: 1190, t1: 1620, outline: true, move: false });
    var copyEnd = 1620;
    cards.forEach(function (c) {
      var r = 1720 + cards.indexOf(c) * 420;
      var ns = textStart(c.nb, c.ng);
      copy.at(r, ns.x - 2, ns.y + 4, { bend: .2 });
      copy.down(r, r + 70);
      var typed = Math.min(Math.max(c.ng.steps.length * 22, 140), 330);
      s.pop(c.num, r + 20, 360);
      s.type(c.name, copy, { box: c.nb, glyphs: c.ng, t0: r + 60, t1: r + 60 + typed, tail: 120, move: false });
      s.pop(c.plus, r + 60 + typed, 420);
      // The summary streams in on its own while Copy moves on, like a model writing.
      var ss = r + 60 + typed + 40;
      s.type(c.sum, copy, { box: c.sb, glyphs: c.sg, t0: ss, t1: ss + 520, tail: 200, move: false });
      copy.hold(r + 60 + typed);
      copyEnd = ss + 520;
    });
    copy.at(copyEnd - 200, copy.last().x + 40, Math.min(floor, cards.length ? cards[cards.length - 1].sb.y + cards[cards.length - 1].sb.h + 10 : floor));
    copy.leave(copyEnd + 60, copyEnd + 700, offL);

    /* ---------- Pricing: drags out the right panel, types Quote and every price line ---------- */

    var SHIFT = -Math.min(26, R.w * .05);     // the Quote title lands out of line; Polish fixes it
    var nudge = { t0: 4250, t1: 4700 };
    var nudged = null;
    var qs = textStart(tR, gR);
    pricing.at(0, offR, R.y + Math.min(R.h, vh) * .3);
    pricing.at(520, R.x + R.w, R.y);
    pricing.at(1220, R.x, R.y + R.h, { drag: true });
    s.marquee(right, pricing, { box: R, radius: radius, from: { x: R.x + R.w, y: R.y }, to: { x: R.x, y: R.y + R.h }, t0: 520, t1: 1220, keep: 380, move: false });
    pricing.hold(1270);
    pricing.at(1480, qs.x + SHIFT - 4, qs.y + 6);
    pricing.down(1480, 1550);
    var quoteShift = function (t) { return nudged ? nudged(t) : SHIFT; };
    s.type(titleR, pricing, { box: tR, glyphs: gR, t0: 1550, t1: 1860, outline: true, shift: quoteShift, move: false });

    var lineEnd = 1860;
    prices.forEach(function (line, j) {
      var q = 1980 + j * 340;
      var ls = textStart(line.nb, line.ng);
      pricing.at(q, ls.x - 2, ls.y + 4, { bend: .1 });
      pricing.down(q, q + 70);
      var typed = Math.min(Math.max(line.ng.steps.length * 16, 120), 280);
      s.type(line.name, pricing, { box: line.nb, glyphs: line.ng, t0: q + 50, t1: q + 50 + typed, tail: 60, move: false });
      // The line itself (and its rule) is drawn left to right as it fills.
      (function (row, t0, t1) {
        s.touch(row);
        s.track(function (t) { var p = prog(t, t0, t1 - t0); row.style.clipPath = p >= 1 ? 'none' : 'inset(-6px ' + ((1 - out(p)) * 100).toFixed(2) + '% -6px -6px)'; });
      })(line.row, q + 20, q + typed + 440);
      s.touch(line.dots);
      (function (dots, t0) {
        s.track(function (t) { var p = out(prog(t, t0, 260)); dots.style.transform = p >= 1 ? 'none' : 'scaleX(' + p.toFixed(3) + ')'; });
      })(line.dots, q + 50 + typed - 40);
      s.type(line.price, pricing, { box: line.pb, glyphs: line.pg, t0: q + typed + 220, t1: q + typed + 420, tail: 160, move: false });
      pricing.hold(q + 120);
      lineEnd = q + typed + 420;
    });
    var nsP = textStart(noteB, noteG);
    var noteAt = Math.max(lineEnd - 60, 3300);
    pricing.at(noteAt, nsP.x - 4, nsP.y + 6, { bend: .18 });
    pricing.down(noteAt, noteAt + 70);
    s.type(note, pricing, { box: noteB, glyphs: noteG, t0: noteAt + 60, t1: noteAt + 520, tail: 220, move: false });
    pricing.hold(noteAt + 640);
    pricing.leave(noteAt + 760, noteAt + 1400, offR);

    /* ---------- Polish: places the Reach out button, clicks it, then lines up the Quote title ---------- */

    var grab = { x: RB.x + RB.w * .64, y: RB.y + RB.h * .5 };
    var lift = { x: Math.min(120, R.w * .18), y: -Math.min(46, RB.h * .7) };
    polish.at(1300, offR, R.y + Math.min(R.h, vh) * .78);
    polish.at(2150, R.x + R.w * .62, Math.min(RB.y - 60, floor), { bend: .22 });
    polish.at(2750, R.x + R.w * .7, Math.min(RB.y - 84, floor), { bend: .3 });
    s.place(reach, polish, { box: RB, grab: grab, lift: lift, t0: 3050, t1: 3520, keep: 480 });
    // The click.
    s.click(polish, reach, 3700, { box: RB, point: grab });
    // The nudge: grab the Quote title and slide it until it snaps to the centre line.
    var mid = tR.y + tR.h * .55;
    var centre = qs.x + ((gR.steps[gR.steps.length - 1] || { x: 0 }).x - (gR.steps[0] || { x: 0 }).x) / 2;
    nudged = s.nudge(titleR, polish, {
      dx: SHIFT, t0: nudge.t0, t1: nudge.t1, grab: { x: centre, y: mid },
      guide: { x: R.x + R.w / 2, top: R.y + 10, height: tR.y + tR.h + 26 - R.y - 10, label: 'centred' }
    });
    polish.hold(nudge.t1 + 220);
    polish.leave(nudge.t1 + 300, nudge.t1 + 950, offR);
  }
})();
