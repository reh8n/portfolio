/*
 * Services page: the price lines, the cards that open in place, and the build.
 *
 * The build: four agent cursors put the two panels together in about six seconds. It all
 * runs off one clock. Every piece of the show is a track, a plain function of the time, so
 * any frame can be drawn from nothing, and skipping is "stop, then wipe every inline style
 * the show set". The markup underneath is the finished page the whole time; the show only
 * hides parts of it with opacity, transforms and clip-paths, none of which move the layout.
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
  function setOpen(button, open) { button.setAttribute('aria-expanded', open ? 'true' : 'false'); }
  rows.forEach(function (button) {
    button.addEventListener('click', function () {
      setOpen(button, button.getAttribute('aria-expanded') !== 'true');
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

  /* ---------- the build: when to play it at all ---------- */

  function settle() {
    body.classList.remove('sv-building');
    body.classList.add('sv-built');
  }

  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var board = main.querySelector('.sv-board');
  var crew = main.querySelector('.sv-crew');
  // Past 1.8s the CSS failsafe (2.6s) is close, and a page that shows, hides and builds
  // would look broken; a visitor who arrived on a card or mid-page wants the content.
  if (calm || linked || !board || !crew || !root.classList.contains('js') ||
      performance.now() > 1800 || window.scrollY > 40 || !window.requestAnimationFrame) {
    settle();
    return;
  }

  var started = false;
  var done = false;
  var raf = 0;
  var TRIGGERS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'resize'];
  function listen(on) {
    TRIGGERS.forEach(function (type) {
      (on ? window.addEventListener : window.removeEventListener).call(window, type, skip, { passive: true });
    });
  }
  // Any input means the visitor wants the page now.
  function skip() { if (started) finish(); else { done = true; listen(false); settle(); } }
  listen(true);

  // Type is measured letter by letter, so wait (briefly) for the real fonts.
  var fontsReady = document.fonts && document.fonts.load
    ? Promise.all(['700 80px Prompt', '600 18px Prompt', '500 16px Prompt', '400 16px Prompt'].map(function (f) {
        return document.fonts.load(f);
      })).catch(function () {})
    : Promise.resolve();
  Promise.race([fontsReady, new Promise(function (r) { setTimeout(r, 600); })]).then(function () {
    if (done) return;
    if (!root.classList.contains('js')) { skip(); return; }
    try { start(); } catch (e) { finish(); }
  });

  /* ---------- small tools ---------- */

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function prog(t, a, d) { return clamp01((t - a) / d); }
  function inOut(p) { return p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function drag(p) { return p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }
  function out(p) { return 1 - Math.pow(1 - p, 3); }
  function back(p) { var c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); }
  function px(v) { return (Math.round(v * 10) / 10) + 'px'; }

  var B = null;                 // the board's box; everything below is measured from its corner
  function box(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left - B.left, y: r.top - B.top, w: r.width, h: r.height };
  }

  var touched = [];
  function touch(el) { if (touched.indexOf(el) < 0) touched.push(el); return el; }

  function make(cls, color, html) {
    var el = document.createElement('div');
    el.className = cls;
    if (color) el.style.setProperty('--c', color);
    if (html) el.innerHTML = html;
    crew.appendChild(el);
    return el;
  }

  /* Where each letter of an element's text ends, so text can be revealed one letter at a
     time with a clip-path, without touching the text itself (screen readers get it whole). */
  function glyphs(el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode()) && !node.nodeValue.trim()) { /* skip blank nodes */ }
    var r = el.getBoundingClientRect();
    var g = { w: r.width, h: r.height, steps: [] };
    if (!node) return g;
    var text = node.nodeValue;
    var from = text.length - text.replace(/^\s+/, '').length;
    var to = text.replace(/\s+$/, '').length;
    var range = document.createRange();
    range.setStart(node, from);
    for (var i = from; i <= to; i++) {
      var rects, last;
      if (i === from) {
        range.setEnd(node, Math.min(from + 1, to));
        rects = range.getClientRects();
        last = rects[0];
        if (last) g.steps.push({ x: last.left - r.left, top: last.top - r.top, bottom: last.bottom - r.top });
        continue;
      }
      range.setEnd(node, i);
      rects = range.getClientRects();
      last = rects[rects.length - 1];
      if (last) g.steps.push({ x: last.right - r.left, top: last.top - r.top, bottom: last.bottom - r.top });
    }
    return g;
  }
  // Lines above the caret fully shown, the caret's line shown up to the caret.
  function stairs(g, s) {
    var W = g.w + 30;
    return 'polygon(-30px -60px,' + px(W) + ' -60px,' + px(W) + ' ' + px(s.top) + ',' + px(s.x) + ' ' + px(s.top) + ',' +
      px(s.x) + ' ' + px(s.bottom + 3) + ',-30px ' + px(s.bottom + 3) + ')';
  }

  /* ---------- start ---------- */

  function start() {
    started = true;
    var vw = window.innerWidth, vh = window.innerHeight;
    var br = board.getBoundingClientRect();
    B = { left: br.left, top: br.top };

    var left = main.querySelector('.sv-left');
    var right = main.querySelector('.sv-right');
    var titleL = left.querySelector('.sv-title');
    var titleR = right.querySelector('.sv-title');
    var items = [].slice.call(left.querySelectorAll('.sv-item'));
    var lines = [].slice.call(right.querySelectorAll('.sv-line'));
    var note = right.querySelector('.sv-note');
    var reach = right.querySelector('.sv-reach');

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

    var offL = -B.left - 70, offR = vw - B.left + 40;
    var floor = Math.min(vh - B.top, L.y + L.h) - 40;     // lowest point still on screen

    var tracks = [];
    function track(fn) { tracks.push(fn); }

    /* ---------- agents ---------- */

    var POINTER = '<svg viewBox="0 0 22 22"><path d="M3 2 L3 19 L7.5 14.8 L10.4 21.2 L13.4 19.9 L10.6 13.6 L16.6 13.6 Z"/></svg>';
    function agent(name, color, hand) {
      var a = { c: color, hand: hand, pts: [], downs: [], el: make('sv-cursor', color, POINTER + '<span class="sv-tag">' + name + '</span>') };
      a.at = function (t, x, y, how) { a.pts.push({ t: t, x: x, y: y, how: how || null }); return a; };
      a.hold = function (t) { var l = a.pts[a.pts.length - 1]; return a.at(t, l.x, l.y); };
      a.down = function (t0, t1) { a.downs.push([t0, t1]); return a; };
      a.leave = function (t0, t1, x) {
        a.hold(t0).at(t1, x, a.pts[a.pts.length - 1].y - 60, { fade: true });
        a.gone = [t0 + (t1 - t0) * .35, t1];
        return a;
      };
      return a;
    }

    function where(a, t) {
      var w = a.pts;
      if (t <= w[0].t) return { x: w[0].x, y: w[0].y };
      for (var k = 0; k < w.length - 1; k++) {
        var p0 = w[k], p1 = w[k + 1];
        if (t >= p1.t) continue;
        if (p0.x === p1.x && p0.y === p1.y) return { x: p0.x, y: p0.y };
        var how = p1.how || {};
        var p = prog(t, p0.t, p1.t - p0.t);
        var e = how.drag ? drag(p) : how.out ? out(p) : inOut(p);
        var dx = p1.x - p0.x, dy = p1.y - p0.y;
        var bend = how.drag ? 0 : (how.bend != null ? how.bend : .16) * a.hand * (k % 2 ? 1 : -1);
        // A quadratic curve bowed to one side, like a wrist moving a mouse.
        var cx = (p0.x + p1.x) / 2 - dy * bend, cy = (p0.y + p1.y) / 2 + dx * bend;
        var u = 1 - e;
        return { x: u * u * p0.x + 2 * u * e * cx + e * e * p1.x, y: u * u * p0.y + 2 * u * e * cy + e * e * p1.y };
      }
      return { x: w[w.length - 1].x, y: w[w.length - 1].y };
    }

    function drawAgent(a, t) {
      var p = where(a, t);
      a.el.style.transform = 'translate(' + px(p.x - 3) + ',' + px(p.y - 2) + ')';
      var down = a.downs.some(function (d) { return t >= d[0] && t < d[1]; });
      a.el.classList.toggle('is-down', down);
      var o = clamp01((t - a.pts[0].t) / 160);
      if (a.gone) o = Math.min(o, 1 - prog(t, a.gone[0], a.gone[1] - a.gone[0]));
      a.el.style.opacity = o;
    }

    var layout = agent('Layout', '#3d63ff', 1);
    var copy = agent('Copy', '#f2603a', -1);
    var pricing = agent('Pricing', '#11a35a', -1);
    var polish = agent('Polish', '#9a5cf5', 1);

    /* ---------- pieces of the show ---------- */

    // A selection box with corner handles and a size label, dragged from anchor to the cursor.
    function marquee(el, a, b, rad, from, to, t0, t1, keep) {
      touch(el);
      var sel = make('sv-sel', a.c, '<i></i><i></i><i></i><i></i><b></b>');
      sel.style.background = 'color-mix(in srgb, ' + a.c + ' 8%, transparent)';
      var label = sel.querySelector('b');
      a.down(t0, t1);
      track(function (t) {
        var p = prog(t, t0, t1 - t0), e = drag(p);
        var cx = from.x + (to.x - from.x) * e, cy = from.y + (to.y - from.y) * e;
        var x0 = Math.min(from.x, cx), x1 = Math.max(from.x, cx);
        var y0 = Math.min(from.y, cy), y1 = Math.max(from.y, cy);
        el.style.clipPath = p >= 1 ? 'none' : 'inset(' + px(y0 - b.y) + ' ' + px(b.x + b.w - x1) + ' ' + px(b.y + b.h - y1) + ' ' + px(x0 - b.x) + ' round ' + px(rad) + ')';
        var on = t >= t0 && t < t1 + keep;
        sel.style.opacity = on ? (t < t1 ? 1 : 1 - prog(t, t1 + keep - 220, 220)) : 0;
        if (on) {
          sel.style.transform = 'translate(' + px(x0) + ',' + px(y0) + ')';
          sel.style.width = px(x1 - x0);
          sel.style.height = px(y1 - y0);
          label.textContent = Math.round(x1 - x0) + ' × ' + Math.round(y1 - y0);
        }
      });
    }

    // Letters appear one at a time behind a caret. shift(t) is any sideways offset the
    // element has at that moment (the Quote title starts out of line).
    function typing(el, b, g, a, t0, t1, opts) {
      opts = opts || {};
      touch(el);
      var caret = make('sv-caret', a.c);
      var outline = opts.outline ? make('sv-sel is-soft', a.c) : null;
      var n = g.steps.length - 1;
      if (n < 1) return;
      var first = g.steps[0], end = g.steps[n];
      track(function (t) {
        var p = prog(t, t0, t1 - t0);
        var s = g.steps[Math.round(p * n)];
        el.style.clipPath = p >= 1 ? 'none' : stairs(g, s);
        var dx = opts.shift ? opts.shift(t) : 0;
        var tail = opts.tail || 520;
        var on = t >= t0 - 80 && t < t1 + tail;
        var lit = t <= t1 || Math.floor((t - t1) / 240) % 2 === 1;
        caret.style.opacity = on && lit ? 1 : 0;
        if (on) {
          caret.style.transform = 'translate(' + px(b.x + s.x + dx + 1) + ',' + px(b.y + s.top) + ')';
          caret.style.height = px(s.bottom - s.top);
        }
        if (outline) {
          var vis = t >= t0 - 60 && t < t1 + tail;
          outline.style.opacity = vis ? 1 - prog(t, t1 + tail - 200, 200) : 0;
          if (vis) {
            var x0 = Math.min(first.x, end.x) - 10;
            outline.style.transform = 'translate(' + px(b.x + x0 + dx) + ',' + px(b.y + Math.min(first.top, 0) - 6) + ')';
            outline.style.width = px(Math.max(end.x, first.x) - x0 + 10);
            outline.style.height = px(Math.max(end.bottom, b.h) - Math.min(first.top, 0) + 12);
          }
        }
      });
    }

    function pop(el, t0, dur) {
      touch(el);
      track(function (t) {
        var p = prog(t, t0, dur);
        el.style.opacity = clamp01(p * 2.2);
        el.style.transform = p >= 1 ? 'none' : 'scale(' + (.4 + .6 * back(p)).toFixed(3) + ')';
      });
    }

    function textStart(b, g) { var s = g.steps[0] || { x: 0, top: 0, bottom: b.h }; return { x: b.x + s.x, y: b.y + (s.top + s.bottom) / 2 }; }

    /* ---------- Layout: drags out the left panel, then the four cards ---------- */

    layout.at(0, offL, L.y + Math.min(L.h, vh) * .42);
    layout.at(380, L.x, L.y);
    layout.at(1100, L.x + L.w, L.y + L.h, { drag: true });
    marquee(left, layout, L, radius, { x: L.x, y: L.y }, { x: L.x + L.w, y: L.y + L.h }, 380, 1100, 380);
    layout.hold(1160);
    var cardEnd = 0;
    cards.forEach(function (c, i) {
      var s = 1260 + i * 330;
      var tl = { x: c.b.x, y: c.b.y }, brc = { x: c.b.x + c.b.w, y: c.b.y + c.b.h };
      var from = i % 2 ? brc : tl, to = i % 2 ? tl : brc;
      layout.at(s, from.x, from.y, { bend: .12 });
      layout.at(s + 230, to.x, to.y, { drag: true });
      marquee(c.el, layout, c.b, cardRadius, from, to, s, s + 230, 260);
      cardEnd = s + 230;
    });
    layout.hold(cardEnd + 200);
    layout.at(cardEnd + 700, L.x + L.w * .3, Math.min(floor, L.y + L.h - 30));
    layout.leave(cardEnd + 900, cardEnd + 1500, offL);

    /* ---------- Copy: types the Services title, then each card's name and summary ---------- */

    var hs = textStart(tL, gL);
    copy.at(480, offL, floor);
    copy.at(1120, hs.x - 4, hs.y + 6);
    copy.down(1120, 1190);
    typing(titleL, tL, gL, copy, 1190, 1620, { outline: true });
    var copyEnd = 1620;
    cards.forEach(function (c, i) {
      var r = 1720 + i * 420;
      var ns = textStart(c.nb, c.ng);
      copy.at(r, ns.x - 2, ns.y + 4, { bend: .2 });
      copy.down(r, r + 70);
      var typed = Math.min(Math.max(c.ng.steps.length * 22, 140), 330);
      pop(c.num, r + 20, 360);
      typing(c.name, c.nb, c.ng, copy, r + 60, r + 60 + typed, { tail: 120 });
      pop(c.plus, r + 60 + typed, 420);
      // The summary streams in on its own while Copy moves on, like a model writing.
      var ss = r + 60 + typed + 40;
      typing(c.sum, c.sb, c.sg, copy, ss, ss + 520, { tail: 200 });
      copy.hold(r + 60 + typed);
      copyEnd = ss + 520;
    });
    copy.at(copyEnd - 200, copy.pts[copy.pts.length - 1].x + 40, Math.min(floor, cards.length ? cards[cards.length - 1].sb.y + cards[cards.length - 1].sb.h + 10 : floor));
    copy.leave(copyEnd + 60, copyEnd + 700, offL);

    /* ---------- Pricing: drags out the right panel, types Quote and every price line ---------- */

    var SHIFT = -Math.min(26, R.w * .05);     // the Quote title lands out of line; Polish fixes it
    var nudge = { t0: 4250, t1: 4700 };
    var qs = textStart(tR, gR);
    pricing.at(0, offR, R.y + Math.min(R.h, vh) * .3);
    pricing.at(520, R.x + R.w, R.y);
    pricing.at(1220, R.x, R.y + R.h, { drag: true });
    marquee(right, pricing, R, radius, { x: R.x + R.w, y: R.y }, { x: R.x, y: R.y + R.h }, 520, 1220, 380);
    pricing.hold(1270);
    pricing.at(1480, qs.x + SHIFT - 4, qs.y + 6);
    pricing.down(1480, 1550);
    var quoteShift = function (t) {
      if (t < nudge.t0) return SHIFT;
      if (t >= nudge.t1) return 0;
      return where(polish, t).x - grabTo.x;
    };
    typing(titleR, tR, gR, pricing, 1550, 1860, { outline: true, shift: quoteShift });
    touch(titleR);
    track(function (t) { var d = quoteShift(t); titleR.style.transform = d ? 'translateX(' + px(d) + ')' : 'none'; });

    var lineEnd = 1860;
    prices.forEach(function (line, j) {
      var q = 1980 + j * 340;
      var ls = textStart(line.nb, line.ng);
      pricing.at(q, ls.x - 2, ls.y + 4, { bend: .1 });
      pricing.down(q, q + 70);
      var typed = Math.min(Math.max(line.ng.steps.length * 16, 120), 280);
      typing(line.name, line.nb, line.ng, pricing, q + 50, q + 50 + typed, { tail: 60 });
      // The line itself (and its rule) is drawn left to right as it fills.
      (function (row, t0, t1) {
        touch(row);
        track(function (t) { var p = prog(t, t0, t1 - t0); row.style.clipPath = p >= 1 ? 'none' : 'inset(-6px ' + ((1 - out(p)) * 100).toFixed(2) + '% -6px -6px)'; });
      })(line.row, q + 20, q + typed + 440);
      touch(line.dots);
      (function (dots, t0) {
        track(function (t) { var p = out(prog(t, t0, 260)); dots.style.transform = p >= 1 ? 'none' : 'scaleX(' + p.toFixed(3) + ')'; });
      })(line.dots, q + 50 + typed - 40);
      typing(line.price, line.pb, line.pg, pricing, q + typed + 220, q + typed + 420, { tail: 160 });
      pricing.hold(q + 120);
      lineEnd = q + typed + 420;
    });
    var nsP = textStart(noteB, noteG);
    var noteAt = Math.max(lineEnd - 60, 3300);
    pricing.at(noteAt, nsP.x - 4, nsP.y + 6, { bend: .18 });
    pricing.down(noteAt, noteAt + 70);
    typing(note, noteB, noteG, pricing, noteAt + 60, noteAt + 520, { tail: 220 });
    pricing.hold(noteAt + 640);
    pricing.leave(noteAt + 760, noteAt + 1400, offR);

    /* ---------- Polish: places the Reach out button, clicks it, then lines up the Quote title ---------- */

    var grab = { x: RB.x + RB.w * .64, y: RB.y + RB.h * .5 };
    var lift = { x: Math.min(120, R.w * .18), y: -Math.min(46, RB.h * .7) };
    polish.at(1300, offR, R.y + Math.min(R.h, vh) * .78);
    polish.at(2150, R.x + R.w * .62, Math.min(RB.y - 60, floor), { bend: .22 });
    polish.at(2750, R.x + R.w * .7, Math.min(RB.y - 84, floor), { bend: .3 });
    polish.at(3050, grab.x + lift.x, grab.y + lift.y, { bend: .14 });
    polish.down(3050, 3520);
    polish.at(3440, grab.x - 3, grab.y + 2, { drag: true });
    polish.at(3520, grab.x, grab.y, { out: true });
    var buttonSel = make('sv-sel', polish.c, '<i></i><i></i><i></i><i></i>');
    touch(reach);
    track(function (t) {
      var p = prog(t, 3050, 120);
      var at = t < 3050 ? { x: grab.x + lift.x, y: grab.y + lift.y } : t < 3520 ? where(polish, t) : grab;
      var dx = at.x - grab.x, dy = at.y - grab.y;
      var sc = t >= 3520 ? 1 : .94 + .06 * out(prog(t, 3050, 470));
      reach.style.opacity = t >= 3520 ? '' : p;
      reach.style.transform = t >= 3520 ? 'none' : 'translate(' + px(dx) + ',' + px(dy) + ') scale(' + sc.toFixed(3) + ')';
      var on = t >= 3050 && t < 4000;
      buttonSel.style.opacity = on ? 1 - prog(t, 3780, 220) : 0;
      if (on) {
        buttonSel.style.transform = 'translate(' + px(RB.x + dx - 4) + ',' + px(RB.y + dy - 4) + ')';
        buttonSel.style.width = px(RB.w + 8);
        buttonSel.style.height = px(RB.h + 8);
      }
    });
    // The click.
    polish.hold(3700);
    polish.down(3700, 3800);
    var ripple = make('sv-ripple', polish.c, '<span></span>');
    ripple.style.transform = 'translate(' + px(RB.x) + ',' + px(RB.y) + ')';
    ripple.style.width = px(RB.w);
    ripple.style.height = px(RB.h);
    var dot = ripple.firstChild;
    var reachR = Math.hypot(Math.max(grab.x - RB.x, RB.x + RB.w - grab.x), RB.h) / 20;
    track(function (t) {
      var p = prog(t, 3760, 700);
      dot.style.opacity = p > 0 && p < 1 ? (1 - p).toFixed(3) : 0;
      dot.style.transform = 'translate(' + px(grab.x - RB.x) + ',' + px(grab.y - RB.y) + ') scale(' + (out(p) * reachR).toFixed(3) + ')';
    });
    // The nudge: grab the Quote title and slide it until it snaps to the centre line.
    var mid = tR.y + tR.h * .55;
    var centre = qs.x + ((gR.steps[gR.steps.length - 1] || { x: 0 }).x - (gR.steps[0] || { x: 0 }).x) / 2;
    var grabTo = { x: centre, y: mid };
    polish.at(nudge.t0, centre + SHIFT, mid, { bend: .2 });
    polish.down(nudge.t0, nudge.t1 + 60);
    polish.at(nudge.t0 + 330, centre + 5, mid, { drag: true });
    polish.at(nudge.t1, centre, mid, { out: true });
    var guide = make('sv-guide', '#ff3d8b', '<b>centred</b>');
    var gx = R.x + R.w / 2;
    guide.style.transform = 'translate(' + px(gx) + ',' + px(R.y + 10) + ')';
    guide.style.height = px(tR.y + tR.h + 26 - R.y - 10);
    track(function (t) {
      var on = t >= nudge.t0 + 200 && t < nudge.t1 + 420;
      guide.style.opacity = on ? Math.min(prog(t, nudge.t0 + 200, 120), 1 - prog(t, nudge.t1 + 220, 200)) : 0;
    });
    polish.hold(nudge.t1 + 220);
    polish.leave(nudge.t1 + 300, nudge.t1 + 950, offR);

    var agents = [layout, copy, pricing, polish];
    var END = 0;
    agents.forEach(function (a) { END = Math.max(END, a.pts[a.pts.length - 1].t); });
    END += 40;

    function draw(t) {
      for (var i = 0; i < tracks.length; i++) tracks[i](t);
      for (var k = 0; k < agents.length; k++) drawAgent(agents[k], t);
    }

    // First frame and the hand-over from the CSS hiding happen in the same task, so the
    // finished page never shows in between.
    draw(0);
    body.classList.add('sv-building');

    var clock = 0, last = 0;
    function frame(now) {
      if (done) return;
      // Steps are capped, so a tab in the background resumes where it was instead of jumping.
      clock += last ? Math.min(now - last, 50) : 16;
      last = now;
      draw(clock);
      if (clock >= END) finish();
      else raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  }

  /* Wipe everything the show set. What is left is the page exactly as written. */
  function finish() {
    if (done && !started) return;
    done = true;
    started = false;
    cancelAnimationFrame(raf);
    listen(false);
    touched.forEach(function (el) {
      el.style.removeProperty('clip-path');
      el.style.removeProperty('opacity');
      el.style.removeProperty('transform');
      if (!el.getAttribute('style')) el.removeAttribute('style');
    });
    crew.textContent = '';
    // Flush while transitions are still off (.sv-building), so nothing eases back into place.
    void board.offsetWidth;
    settle();
  }
})();
