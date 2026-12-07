/*
 * Agent cursors: four labelled cursors (Layout, Copy, Pricing, Polish) put a page together
 * on load in a few seconds. Needs css/agents.css. Any pointerdown, keydown, wheel or
 * touchstart skips to the finished page at once. Reduced motion, a page that loads scrolled
 * down, or a #hash target below the first screen: no build at all.
 *
 * How it works. One clock drives everything. Every piece of the show is a track, a plain
 * function of the time t (ms), so any frame can be drawn from nothing, and skipping is
 * "stop, then put back every inline style the show set". The markup is the finished page the
 * whole time; the show only hides parts of it with opacity, transforms and clip-paths, none
 * of which move the layout, so element boxes after a build, after a skip and with reduced
 * motion are the same. Text is typed with a clip-path over the real text (never changed, so
 * screen readers get it whole). Cursors and helpers live in one fixed, aria-hidden layer
 * that is removed at the end. Coordinates are viewport pixels (getBoundingClientRect).
 *
 * ---------- 1. Generic mode: mark the blocks, no script needed ----------
 *
 * Load css/agents.css and js/agents.js on the page and mark blocks in the HTML:
 *
 *   data-agent="panel"   drawn into existence with a marquee (corner handles, size label)
 *   data-agent="type"    typed letter by letter behind a caret (headings get a dashed box)
 *   data-agent="copy"    streamed in quickly, like a model writing; the cursor moves on
 *   data-agent="place"   carried in by a cursor and set down with a selection box
 *   data-agent="pops"    each child pops in, one after another (chips, tags, pills)
 *   data-agent="group"   no show of its own: a wrapper that waits with its blocks inside
 *   data-agent-by="Copy"     which cursor does it (Layout, Copy, Pricing, Polish)
 *   data-agent-at="900"      do not start before 900ms
 *   data-agent-click         (place) click it once it is down, with a ripple
 *   data-agent-nudge="-40"   (type) typed 40px out of line, then Polish drags it onto a guide
 *
 * Marked blocks are hidden from the first paint by css/agents.css (only under .js, and only
 * for 2.6s if the engine never starts). Only blocks in the first screen are built; marked
 * blocks further down are simply shown, so keep their .rise class for the scroll reveal
 * (the engine removes .rise from the blocks it builds). A block inside a marked block waits
 * for its parent. The run starts by itself unless <main> has data-agents="manual"; then call
 * Agents.auto({ budget: 4200 }) yourself.
 *
 * ---------- 2. Scripted mode: a timeline of your own ----------
 *
 *   var show = Agents.show({
 *     alias: 'xp',             // optional: body also gets xp-building / xp-built
 *     skip: false,             // true: do not play (for example a deep link)
 *     manual: false,           // true: wait for show.start()
 *     fonts: [...],            // font specs to wait for (briefly) before measuring
 *     plan: function (s) {     // s: the stage, below. Times are ms from the start.
 *       var copy = s.agent('Copy');
 *       var h = document.querySelector('h1');
 *       s.type(h, copy, { t0: 500, t1: 1100, outline: true });  // also moves the cursor there
 *       var card = document.querySelector('.card');
 *       s.marquee(card, s.agent('Layout'), { t0: 400, t1: 1000 });
 *       copy.leave(1500, 2100, s.offL);
 *     },
 *     onFinish: function (how) {}   // how: 'end', 'skip', 'error' or 'off' (never played)
 *   });
 *   show.start(); show.finish(); show.playing; show.done;
 *
 * Body classes: ag-building while it plays, ag-built once it is over (also when it never
 * played). Hide your blocks before the first paint with CSS keyed off them, for example
 * .js .page-x:not(.ag-building):not(.ag-built) .thing { opacity: 0; animation: ag-failsafe 1ms 2.6s forwards; }
 * inside @media (prefers-reduced-motion: no-preference). The first frame is drawn in the same
 * task that adds ag-building, so nothing flashes in between.
 *
 * The stage s:
 *   s.vw, s.vh, s.offL, s.offR    viewport size; x just off the left / right edge
 *   s.box(el)                     { x, y, w, h }
 *   s.glyphs(el), s.textStart(box, glyphs)   where each letter ends; where the text begins
 *   Agents.tighten(glyphs, el)    clamp them to the line boxes (big, tightly set headings)
 *   s.agent(name[, hand])         a cursor: .at(t, x, y[, { drag, out, bend }]), .hold(t),
 *                                 .down(t0, t1) (pressed), .leave(t0, t1, x),
 *                                 .path(t0, t1, fn(t) -> { x, y }) (rides along something moving)
 *   s.where(agent, t)             the cursor's point at time t
 *   s.marquee(el, a, { t0, t1, from, to, box, radius, keep, label, move })   el may be null
 *   s.type(el, a, { t0, t1, outline, shift(t), tail, move })
 *   s.pop(el, t0, dur)
 *   s.place(el, a, { t0, t1, grab, lift, keep, move })   picked up at t0, set down at t1
 *   s.click(a, el, t, { point, move })                    press and ripple
 *   s.nudge(el, a, { dx, t0, t1, grab, guide: { x, top, height, label } | false })  returns shift(t)
 *   s.guide({ x, top, height, from, to, label })
 *   s.track(fn(t)), s.touch(el), s.make(className, colour, html), s.until(t), s.layer   lower level
 *   option move: false leaves the cursor path to you (the primitive only presses the button).
 * Agents.CREW holds the four names and colours. Agents.ease has the easing helpers.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var body = document.body;

  var CREW = { Layout: '#3d63ff', Copy: '#f2603a', Pricing: '#11a35a', Polish: '#9a5cf5' };
  var HAND = { Layout: 1, Copy: -1, Pricing: -1, Polish: 1 };
  var GUIDE = '#ff3d8b';
  var POINTER = '<svg viewBox="0 0 22 22"><path d="M3 2 L3 19 L7.5 14.8 L10.4 21.2 L13.4 19.9 L10.6 13.6 L16.6 13.6 Z"/></svg>';
  var FONTS = ['700 80px Prompt', '600 18px Prompt', '500 16px Prompt', '400 16px Prompt'];
  var TRIGGERS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

  /* ---------- small tools ---------- */

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function prog(t, a, d) { return clamp01((t - a) / d); }
  function inOut(p) { return p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function drag(p) { return p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }
  function out(p) { return 1 - Math.pow(1 - p, 3); }
  function back(p) { var c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); }
  function px(v) { return (Math.round(v * 10) / 10) + 'px'; }

  function box(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  /* Where each letter of an element's text ends, so text can be revealed one letter at a
     time with a clip-path, without touching the text itself (screen readers get it whole). */
  function glyphs(el) {
    var r = el.getBoundingClientRect();
    var g = { w: r.width, h: r.height, steps: [] };
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var nodes = [], node;
    while ((node = walker.nextNode())) if (node.nodeValue.trim()) nodes.push(node);
    if (!nodes.length) return g;
    var range = document.createRange();
    nodes.forEach(function (node, k) {
      var text = node.nodeValue;
      var from = k === 0 ? text.length - text.replace(/^\s+/, '').length : 0;
      var to = k === nodes.length - 1 ? text.replace(/\s+$/, '').length : text.length;
      range.setStart(node, from);
      for (var i = from; i <= to; i++) {
        var rects, last;
        if (i === from) {
          if (k > 0) continue;          // a later node starts where the one before ended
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
    });
    return g;
  }
  /* The text's own line boxes instead of the font's taller content boxes, so a caret or a
     reveal on one line of a tightly set heading does not reach into the next. */
  function tighten(g, el) {
    var cs = getComputedStyle(el);
    var lh = parseFloat(cs.lineHeight);
    if (!lh) lh = parseFloat(cs.fontSize) * 1.2;
    g.steps.forEach(function (s) {
      var mid = (s.top + s.bottom) / 2;
      if (s.bottom - s.top > lh) { s.top = mid - lh / 2; s.bottom = mid + lh / 2; }
    });
    return g;
  }
  // Lines above the caret fully shown, the caret's line shown up to the caret.
  function stairs(g, s) {
    var W = g.w + 30;
    return 'polygon(-30px -60px,' + px(W) + ' -60px,' + px(W) + ' ' + px(s.top) + ',' + px(s.x) + ' ' + px(s.top) + ',' +
      px(s.x) + ' ' + px(s.bottom + 3) + ',-30px ' + px(s.bottom + 3) + ')';
  }
  function textStart(b, g) { var s = g.steps[0] || { x: 0, top: 0, bottom: b.h }; return { x: b.x + s.x, y: b.y + (s.top + s.bottom) / 2 }; }

  function radiusOf(el) { return el ? parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 : 0; }

  function cssReady() { return !!getComputedStyle(root).getPropertyValue('--ag-ready').trim(); }

  /** No build for this load? (Reduced motion, scrolled, too late, a hash target below the fold.) */
  function unwanted(o) {
    if (o.skip || !window.requestAnimationFrame || !root.classList.contains('js') || !cssReady()) return true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    // Past 1.8s the CSS failsafe (2.6s) is close, and a page that shows, hides and builds
    // would look broken; a visitor who arrived mid-page wants the content.
    if (performance.now() > (o.latest || 1800) || window.scrollY > 40) return true;
    if (location.hash && !o.ignoreHash) {
      var id = '';
      try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { return true; }
      var target = id && document.getElementById(id);
      if (target && target.getBoundingClientRect().top > window.innerHeight * .8) return true;
    }
    return false;
  }

  /* ---------- one show ---------- */

  function Show(o) {
    var show = { playing: false, done: false };
    var names = ['ag'].concat(o.alias ? [o.alias] : []);
    var started = false, done = false, raf = 0;
    var layer = null, touched = [], tracks = [], agents = [], ends = [];
    var startW = 0, startY = 0;

    function state(s) {
      names.forEach(function (n) {
        body.classList.toggle(n + '-building', s === 'building');
        body.classList.toggle(n + '-built', s === 'built');
      });
    }

    function onScroll() { if (Math.abs(window.scrollY - startY) > 60) skip(); }
    function onResize() { if (started && window.innerWidth !== startW) skip(); }
    function listen(on) {
      var f = on ? window.addEventListener : window.removeEventListener;
      // Capture, so the page is finished before its own handlers see the event.
      TRIGGERS.forEach(function (type) { f.call(window, type, skip, { capture: true, passive: true }); });
      f.call(window, 'pagehide', skip);
      f.call(window, 'resize', onResize);
      f.call(window, 'scroll', onScroll, { passive: true });
    }
    function skip() { finish('skip'); }

    /* Put back everything the show set. What is left is the page exactly as written. */
    function finish(how) {
      if (done) return;
      done = true;
      show.done = true;
      show.playing = false;
      cancelAnimationFrame(raf);
      listen(false);
      touched.forEach(function (t) {
        ['clip-path', 'opacity', 'transform'].forEach(function (p, i) {
          if (t.saved[i]) t.el.style.setProperty(p, t.saved[i]); else t.el.style.removeProperty(p);
        });
        if (!t.el.getAttribute('style')) t.el.removeAttribute('style');
      });
      if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
      // Flush while transitions are still off (.ag-building .ag-on), so nothing eases back.
      void body.offsetWidth;
      touched.forEach(function (t) { t.el.classList.remove('ag-on'); });
      state('built');
      started = false;
      if (o.onFinish) { try { o.onFinish(how || 'end'); } catch (e) { /* the page is shown regardless */ } }
    }

    /* ---------- the stage: tools for a plan ---------- */

    function touch(el) {
      for (var i = 0; i < touched.length; i++) if (touched[i].el === el) return el;
      touched.push({ el: el, saved: [el.style.getPropertyValue('clip-path'), el.style.getPropertyValue('opacity'), el.style.getPropertyValue('transform')] });
      el.classList.add('ag-on');
      el.classList.remove('rise');      // built here, so the scroll reveal must not animate it too
      return el;
    }
    function make(cls, color, html) {
      var el = document.createElement('div');
      el.className = cls;
      if (color) el.style.setProperty('--c', color);
      if (html) el.innerHTML = html;
      layer.appendChild(el);
      return el;
    }
    function track(fn) { tracks.push(fn); }

    function agent(name, hand) {
      var color = CREW[name] || CREW.Layout;
      var a = { name: name, c: color, hand: hand || HAND[name] || 1, pts: [], downs: [],
        el: make('ag-cursor', color, POINTER + '<span class="ag-tag">' + name + '</span>') };
      a.at = function (t, x, y, how) {
        var p = { t: t, x: x, y: y, how: how || null }, k = a.pts.length;
        while (k > 0 && a.pts[k - 1].t > t) k--;
        a.pts.splice(k, 0, p);
        return a;
      };
      a.last = function () { return a.pts[a.pts.length - 1]; };
      a.hold = function (t) { var l = a.last(); return a.at(t, l.x, l.y); };
      a.down = function (t0, t1) { a.downs.push([t0, t1]); return a; };
      // Between t0 and t1 the cursor is wherever fn(t) says (riding on something that moves).
      a.path = function (t0, t1, fn) {
        a.paths = (a.paths || []).concat([[t0, t1, fn]]);
        var p0 = fn(t0), p1 = fn(t1);
        a.at(t0, p0.x, p0.y);
        return a.at(t1, p1.x, p1.y, { drag: true });
      };
      a.leave = function (t0, t1, x) {
        a.hold(t0).at(t1, x, a.last().y - 60, { fade: true });
        a.gone = [t0 + (t1 - t0) * .35, t1];
        return a;
      };
      agents.push(a);
      return a;
    }

    function where(a, t) {
      if (a.paths) for (var i = 0; i < a.paths.length; i++) if (t >= a.paths[i][0] && t < a.paths[i][1]) return a.paths[i][2](t);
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
      var op = clamp01((t - a.pts[0].t) / 160);
      if (a.gone) op = Math.min(op, 1 - prog(t, a.gone[0], a.gone[1] - a.gone[0]));
      a.el.style.opacity = op;
    }

    // A selection box with corner handles and a size label, dragged from one corner to the
    // other; el (if given) shows only inside it until it is complete.
    function marquee(el, a, m) {
      var b = m.box || box(el);
      var rad = m.radius != null ? m.radius : radiusOf(el);
      var from = m.from || { x: b.x, y: b.y }, to = m.to || { x: b.x + b.w, y: b.y + b.h };
      var t0 = m.t0, t1 = m.t1, keep = m.keep != null ? m.keep : 300;
      if (el) touch(el);
      var sel = make('ag-sel', a.c, '<i></i><i></i><i></i><i></i>' + (m.label === false ? '' : '<b></b>'));
      sel.style.background = 'color-mix(in srgb, ' + a.c + ' 8%, transparent)';
      var label = sel.querySelector('b');
      a.down(t0, t1);
      if (m.move !== false) { a.at(t0, from.x, from.y); a.at(t1, to.x, to.y, { drag: true }); }
      track(function (t) {
        var p = prog(t, t0, t1 - t0), e = drag(p);
        var cx = from.x + (to.x - from.x) * e, cy = from.y + (to.y - from.y) * e;
        var x0 = Math.min(from.x, cx), x1 = Math.max(from.x, cx);
        var y0 = Math.min(from.y, cy), y1 = Math.max(from.y, cy);
        if (el) el.style.clipPath = p >= 1 ? 'none' : 'inset(' + px(y0 - b.y) + ' ' + px(b.x + b.w - x1) + ' ' + px(b.y + b.h - y1) + ' ' + px(x0 - b.x) + ' round ' + px(rad) + ')';
        var on = t >= t0 && t < t1 + keep;
        sel.style.opacity = on ? (t < t1 ? 1 : 1 - prog(t, t1 + keep - 220, 220)) : 0;
        if (on) {
          sel.style.transform = 'translate(' + px(x0) + ',' + px(y0) + ')';
          sel.style.width = px(x1 - x0);
          sel.style.height = px(y1 - y0);
          if (label) label.textContent = Math.round(x1 - x0) + ' × ' + Math.round(y1 - y0);
        }
      });
      ends.push(t1 + keep);
    }

    // Letters appear one at a time behind a caret. shift(t) is any sideways offset the
    // element has at that moment (see nudge).
    function type(el, a, m) {
      var b = m.box || box(el), g = m.glyphs || glyphs(el);
      var t0 = m.t0, t1 = m.t1;
      touch(el);
      var caret = make('ag-caret', a.c);
      var outline = m.outline ? make('ag-sel is-soft', a.c) : null;
      var n = g.steps.length - 1;
      if (n < 1) return;
      var first = g.steps[0], end = g.steps[n];
      if (m.move !== false) {
        var s0 = textStart(b, g), dx0 = m.shift ? m.shift(t0 - 70) : 0;
        a.at(t0 - 70, s0.x + dx0 - 4, s0.y + 6);
        a.down(t0 - 70, t0);
      }
      var tail = m.tail || 520;
      track(function (t) {
        var p = prog(t, t0, t1 - t0);
        var s = g.steps[Math.round(p * n)];
        el.style.clipPath = t < t0 ? 'inset(0 100% 100% 0)' : p >= 1 ? 'none' : stairs(g, s);
        var dx = m.shift ? m.shift(t) : 0;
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
      ends.push(t1 + tail);
    }

    function pop(el, t0, dur) {
      touch(el);
      track(function (t) {
        var p = prog(t, t0, dur);
        el.style.opacity = clamp01(p * 2.2);
        el.style.transform = p >= 1 ? 'none' : 'scale(' + (.4 + .6 * back(p)).toFixed(3) + ')';
      });
      ends.push(t0 + dur);
    }

    // Picked up at t0 (offset by lift), carried to its place by t1, with a selection box.
    function place(el, a, m) {
      var b = m.box || box(el);
      var grab = m.grab || { x: b.x + b.w * .64, y: b.y + b.h * .5 };
      var lift = m.lift || { x: Math.min(110, b.w * .3 + 30), y: -Math.min(46, b.h * .7 + 10) };
      var t0 = m.t0, t1 = m.t1, keep = m.keep != null ? m.keep : 480;
      if (m.move !== false) {
        a.at(t0, grab.x + lift.x, grab.y + lift.y, { bend: .14 });
        a.down(t0, t1);
        a.at(t1 - 80, grab.x - 3, grab.y + 2, { drag: true });
        a.at(t1, grab.x, grab.y, { out: true });
      }
      var sel = make('ag-sel', a.c, '<i></i><i></i><i></i><i></i>');
      touch(el);
      track(function (t) {
        var p = prog(t, t0, 120);
        var at = t < t0 ? { x: grab.x + lift.x, y: grab.y + lift.y } : t < t1 ? where(a, t) : grab;
        var dx = at.x - grab.x, dy = at.y - grab.y;
        var sc = t >= t1 ? 1 : .94 + .06 * out(prog(t, t0, t1 - t0));
        el.style.opacity = t >= t1 ? '' : p;
        el.style.transform = t >= t1 ? 'none' : 'translate(' + px(dx) + ',' + px(dy) + ') scale(' + sc.toFixed(3) + ')';
        var on = t >= t0 && t < t1 + keep;
        sel.style.opacity = on ? 1 - prog(t, t1 + keep - 220, 220) : 0;
        if (on) {
          sel.style.transform = 'translate(' + px(b.x + dx - 4) + ',' + px(b.y + dy - 4) + ')';
          sel.style.width = px(b.w + 8);
          sel.style.height = px(b.h + 8);
        }
      });
      ends.push(t1 + keep);
    }

    // A press at time t and a ripple spreading from the point inside el's box.
    function click(a, el, t, m) {
      m = m || {};
      var b = m.box || box(el);
      var at = m.point || { x: b.x + b.w * .64, y: b.y + b.h * .5 };
      if (m.move !== false) a.at(t, at.x, at.y);
      a.down(t, t + 100);
      var cs = el ? getComputedStyle(el) : null;
      var ripple = make('ag-ripple', a.c, '<span></span>');
      ripple.style.transform = 'translate(' + px(b.x) + ',' + px(b.y) + ')';
      ripple.style.width = px(b.w);
      ripple.style.height = px(b.h);
      ripple.style.borderRadius = m.radius != null ? px(m.radius) : cs ? cs.borderTopLeftRadius : '999px';
      ripple.style.color = m.color || (cs ? cs.color : '#fff');
      var dot = ripple.firstChild;
      var reach = Math.hypot(Math.max(at.x - b.x, b.x + b.w - at.x), b.h) / 20;
      track(function (now) {
        var p = prog(now, t + 60, 700);
        dot.style.opacity = p > 0 && p < 1 ? (1 - p).toFixed(3) : 0;
        dot.style.transform = 'translate(' + px(at.x - b.x) + ',' + px(at.y - b.y) + ') scale(' + (out(p) * reach).toFixed(3) + ')';
      });
      ends.push(t + 760);
    }

    function guide(m) {
      var g = make('ag-guide', m.color || GUIDE, '<b>' + (m.label || 'aligned') + '</b>');
      g.style.transform = 'translate(' + px(m.x) + ',' + px(m.top) + ')';
      g.style.height = px(m.height);
      track(function (t) {
        var on = t >= m.from && t < m.to;
        g.style.opacity = on ? Math.min(prog(t, m.from, 120), 1 - prog(t, m.to - 200, 200)) : 0;
      });
      ends.push(m.to);
    }

    // el sits dx out of line until t0; the cursor grabs it and slides it home by t1.
    // Returns shift(t), the element's offset at any time, for type({ shift }).
    function nudge(el, a, m) {
      var dx = m.dx, t0 = m.t0, t1 = m.t1, grab = m.grab;
      if (!grab) { var b = box(el); grab = { x: b.x + b.w / 2, y: b.y + b.h * .55 }; }
      if (m.move !== false) {
        a.at(t0, grab.x + dx, grab.y, { bend: .2 });
        a.down(t0, t1 + 60);
        a.at(t0 + 330, grab.x + (dx < 0 ? 5 : -5), grab.y, { drag: true });
        a.at(t1, grab.x, grab.y, { out: true });
      }
      function shift(t) {
        if (t < t0) return dx;
        if (t >= t1) return 0;
        return where(a, t).x - grab.x;
      }
      if (m.guide !== false) {
        var gd = m.guide || {};
        var bb = box(el);
        guide({ x: gd.x != null ? gd.x : grab.x, top: gd.top != null ? gd.top : bb.y - 14, height: gd.height != null ? gd.height : bb.h + 28,
          from: t0 + 200, to: t1 + 420, label: gd.label || 'centred', color: gd.color });
      }
      touch(el);
      track(function (t) { var d = shift(t); el.style.transform = d ? 'translateX(' + px(d) + ')' : 'none'; });
      return shift;
    }

    var stage = {
      box: box, glyphs: glyphs, textStart: textStart, touch: touch, make: make, track: track,
      agent: agent, where: where, marquee: marquee, type: type, pop: pop, place: place,
      click: click, guide: guide, nudge: nudge,
      until: function (t) { ends.push(t); }
    };

    /* ---------- run ---------- */

    function build() {
      started = true;
      show.playing = true;
      startW = window.innerWidth;
      startY = window.scrollY;
      stage.vw = window.innerWidth;
      stage.vh = window.innerHeight;
      stage.offL = -70;
      stage.offR = stage.vw + 40;
      layer = document.createElement('div');
      layer.className = 'ag-layer';
      layer.setAttribute('aria-hidden', 'true');
      body.appendChild(layer);

      stage.layer = layer;
      o.plan(stage);

      var END = 0;
      agents.forEach(function (a) { END = Math.max(END, a.pts[a.pts.length - 1].t); });
      ends.forEach(function (t) { END = Math.max(END, t); });
      END += 40;

      function draw(t) {
        for (var i = 0; i < tracks.length; i++) tracks[i](t);
        for (var k = 0; k < agents.length; k++) drawAgent(agents[k], t);
      }

      // The first frame and the hand-over from the CSS hiding happen in the same task, so the
      // finished page never shows in between.
      draw(0);
      state('building');

      var clock = 0, last = 0;
      function frame(now) {
        if (done) return;
        // Steps are capped, so a tab in the background resumes where it was instead of jumping.
        clock += last ? Math.min(now - last, 50) : 16;
        last = now;
        try { draw(clock); } catch (e) { finish('error'); return; }
        if (clock >= END) finish('end');
        else raf = requestAnimationFrame(frame);
      }
      raf = requestAnimationFrame(frame);
    }

    function begin() {
      if (done || started) return;
      if (!root.classList.contains('js')) { finish('off'); return; }
      try { build(); } catch (e) { finish('error'); }
    }

    show.start = function () {
      if (done || started) return;
      var list = o.fonts || (o.manual ? [] : FONTS);
      if (!list.length || !document.fonts || !document.fonts.load) { begin(); return; }
      // Type is measured letter by letter, so wait (briefly) for the real fonts.
      var ready = Promise.all(list.map(function (f) { return document.fonts.load(f); })).catch(function () {});
      Promise.race([ready, new Promise(function (r) { setTimeout(r, 600); })]).then(begin);
    };
    show.finish = function () { finish('skip'); };

    if (unwanted(o)) { finish('off'); return show; }
    listen(true);
    if (!o.manual) show.start();
    return show;
  }

  /* ---------- generic mode: choreograph whatever the page marked ---------- */

  var BY = { panel: 'Layout', type: 'Copy', copy: 'Pricing', place: 'Polish', pops: 'Pricing', group: 'Layout' };
  var ORDER = ['Layout', 'Copy', 'Pricing', 'Polish'];
  var SIDE = { Layout: 'L', Copy: 'L', Pricing: 'R', Polish: 'R' };
  var CORNERS = [[0, 0, 1, 1], [1, 0, 0, 1], [1, 1, 0, 0], [0, 1, 1, 0]];

  function collect(s) {
    var items = [];
    [].forEach.call(document.querySelectorAll('[data-agent]'), function (el) {
      var kind = el.getAttribute('data-agent');
      if (!BY[kind]) return;
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var host = el.parentElement && el.parentElement.closest('[data-agent]');
      var parent = null;
      if (host) {
        for (var k = 0; k < items.length; k++) if (items[k].el === host) parent = items[k];
        if (!parent) return;              // its block is not being built, so it shows with it
      }
      if (r.top > s.vh - 24 || r.bottom < 0) return;
      var item = { el: el, kind: kind, parent: parent, b: box(el),
        by: CREW[el.getAttribute('data-agent-by')] ? el.getAttribute('data-agent-by') : BY[kind],
        at: parseFloat(el.getAttribute('data-agent-at')) || 0,
        click: el.hasAttribute('data-agent-click'),
        nudge: parseFloat(el.getAttribute('data-agent-nudge')) || 0 };
      if (kind === 'type' || kind === 'copy') {
        item.g = tighten(glyphs(el), el);
        item.big = parseFloat(getComputedStyle(el).fontSize) >= 30;
        if (item.g.steps.length < 2) item.kind = 'place';
      }
      if (kind === 'pops') {
        item.kids = [].filter.call(el.children, function (c) {
          var cr = c.getBoundingClientRect();
          return cr.width && cr.top < s.vh && !c.hasAttribute('data-agent');
        });
        if (!item.kids.length) return;
      }
      items.push(item);
    });
    return items;
  }

  /* Pure timing: where every job starts and ends at a given speed. */
  function schedule(s, items, speed, budget) {
    var crew = {};
    ORDER.forEach(function (n, i) { crew[n] = { free: [0, 140, 240, 420][i], at: null, jobs: 0, used: false }; });
    var plan = [], end = 0;
    function travel(c, x, y) {
      if (!c.at) return 480 * speed;
      return clamp(170 + Math.hypot(x - c.at.x, y - c.at.y) * .45, 230, 620) * speed;
    }
    items.forEach(function (it) {
      var c = crew[it.by], b = it.b, job = { it: it };
      it.ready = null;                // schedule runs twice when it has to speed up
      if (it.kind === 'group') { it.done = it.ready = it.parent ? it.parent.ready : 0; plan.push(job); return; }
      var arrive;
      if (it.kind === 'panel') {
        var k = CORNERS[c.jobs % 4];
        var bottom = Math.min(b.y + b.h, s.vh - 16);
        job.from = { x: b.x + b.w * k[0], y: k[1] ? bottom : b.y };
        job.to = { x: b.x + b.w * k[2], y: k[3] ? bottom : b.y };
        arrive = job.from;
      } else if (it.kind === 'type' || it.kind === 'copy') {
        var ts = textStart(b, it.g);
        arrive = { x: ts.x + (it.nudge || 0) - 4, y: ts.y + 6 };
      } else if (it.kind === 'place') {
        job.grab = { x: b.x + b.w * .64, y: b.y + b.h * .5 };
        job.lift = { x: Math.min(110, b.w * .3 + 30), y: -Math.min(46, b.h * .7 + 10) };
        arrive = { x: job.grab.x + job.lift.x, y: job.grab.y + job.lift.y };
      } else {
        var r0 = it.kids[0].getBoundingClientRect();
        arrive = { x: r0.left + r0.width / 2, y: r0.top + r0.height * .6 };
      }
      var t0 = Math.max(c.free + travel(c, arrive.x, arrive.y), it.at * speed, it.parent ? it.parent.ready - 80 * speed : 0);
      var n, dur;
      job.arriveAt = t0;
      if (it.kind === 'panel') {
        dur = clamp(300 + Math.sqrt(b.w * Math.min(b.h, s.vh)) * .8, 420, 820) * speed;
        job.t0 = t0; job.t1 = t0 + dur;
        it.done = job.t1; c.free = job.t1 + 90 * speed;
      } else if (it.kind === 'type') {
        n = it.g.steps.length;
        dur = (it.big ? clamp(n * 34, 360, 700) : clamp(n * 18, 180, 520)) * speed;
        job.t0 = t0 + 70 * speed; job.t1 = job.t0 + dur;
        it.done = job.t1; c.free = job.t1 + 60 * speed;
      } else if (it.kind === 'copy') {
        n = it.g.steps.length;
        dur = clamp(n * 5.5, 380, 950) * speed;
        job.t0 = t0 + 60 * speed; job.t1 = job.t0 + dur;
        it.done = job.t1; c.free = t0 + 220 * speed;
      } else if (it.kind === 'place') {
        job.t0 = t0; job.t1 = t0 + 440 * speed;
        it.done = job.t1; c.free = job.t1 + 120 * speed;
        if (it.click) { job.clickAt = job.t1 + 160 * speed; c.free = job.clickAt + 260 * speed; }
      } else {
        job.t0 = t0; job.step = 85 * speed;
        it.done = t0 + (it.kids.length - 1) * job.step + 380 * speed;
        it.ready = t0;              // what is inside a row of chips need not wait for all of them
        c.free = t0 + it.kids.length * job.step + 100 * speed;
      }
      if (it.ready == null) it.ready = it.done;
      c.at = arrive; c.jobs++; c.used = true;
      plan.push(job);
      end = Math.max(end, it.done);
      if (it.nudge && it.kind === 'type') {
        var nc = crew.Polish;
        var g = it.g, ts2 = textStart(b, g);
        var mid = ts2.x + ((g.steps[g.steps.length - 1] || { x: 0 }).x - (g.steps[0] || { x: 0 }).x) / 2;
        job.nudgeGrab = { x: mid, y: b.y + b.h * .55 };
        var n0 = Math.max(it.done + 160 * speed, nc.free + travel(nc, mid + it.nudge, job.nudgeGrab.y));
        job.nudgeT = [n0, n0 + 450 * speed];
        nc.free = job.nudgeT[1] + 220 * speed; nc.at = job.nudgeGrab; nc.used = true;
        end = Math.max(end, job.nudgeT[1] + 420 * speed);
      }
    });
    ORDER.forEach(function (n) { var c = crew[n]; if (c.used) end = Math.max(end, c.free + 700 * speed); });
    return { plan: plan, crew: crew, end: end };
  }

  function auto(opts) {
    opts = opts || {};
    var budget = opts.budget || 4400;
    return Show({
      alias: opts.alias,
      skip: opts.skip,
      onFinish: function (how) {
        // Skipped before it began: the first-screen blocks show at once, not with a late rise.
        if (how === 'skip' && !document.querySelector('.ag-layer')) {
          [].forEach.call(document.querySelectorAll('[data-agent].rise'), function (el) {
            if (el.getBoundingClientRect().top < window.innerHeight) el.classList.remove('rise');
          });
        }
        if (opts.onFinish) opts.onFinish(how);
      },
      plan: function (s) {
        var items = collect(s);
        var speed = 1, sch = schedule(s, items, 1, budget);
        if (sch.end > budget) { speed = Math.max(.55, budget / sch.end); sch = schedule(s, items, speed, budget); }
        var crew = {};
        ORDER.forEach(function (n) {
          if (!sch.crew[n].used) return;
          var a = s.agent(n);
          var first = null, when = 0;
          sch.plan.forEach(function (j) {
            if (first) return;
            if (j.it.by === n && j.it.kind !== 'group') { first = j; when = j.arriveAt; } else if (n === 'Polish' && j.nudgeT) { first = j; when = j.nudgeT[0]; }
          });
          var y = first ? first.it.b.y + Math.min(first.it.b.h, 80) / 2 : s.vh * .4;
          // Waits off screen, then comes in to its first job.
          a.at(Math.max(0, when - 520 * speed), SIDE[n] === 'L' ? s.offL : s.offR, Math.min(Math.max(y, 80), s.vh - 60));
          crew[n] = a;
        });
        sch.plan.forEach(function (j) {
          var it = j.it, a = crew[it.by];
          if (it.kind === 'group') {
            s.touch(it.el);
          } else if (it.kind === 'panel') {
            s.marquee(it.el, a, { box: it.b, from: j.from, to: j.to, t0: j.t0, t1: j.t1 });
          } else if (it.kind === 'type' || it.kind === 'copy') {
            var shift = null;
            if (j.nudgeT) {
              var nudger = null;
              shift = function (t) { return nudger ? nudger(t) : it.nudge; };
              nudger = s.nudge(it.el, crew.Polish, { dx: it.nudge, t0: j.nudgeT[0], t1: j.nudgeT[1], grab: j.nudgeGrab,
                guide: centred(it.el) ? { label: 'centred' } : { x: it.b.x, label: 'aligned' } });
            }
            s.type(it.el, a, { box: it.b, glyphs: it.g, t0: j.t0, t1: j.t1, outline: it.kind === 'type' && it.big, shift: shift,
              tail: it.kind === 'copy' ? 200 : it.big ? 420 : 260 });
          } else if (it.kind === 'place') {
            s.place(it.el, a, { box: it.b, grab: j.grab, lift: j.lift, t0: j.t0, t1: j.t1 });
            if (j.clickAt) s.click(a, it.el, j.clickAt, { box: it.b, point: j.grab });
          } else {
            it.kids.forEach(function (kid, i) {
              var r = kid.getBoundingClientRect();
              a.at(j.t0 + i * j.step, r.left + r.width / 2, r.top + r.height * .6, { bend: .1 });
              s.pop(kid, j.t0 + i * j.step + 20, 380 * speed);
            });
          }
        });
        ORDER.forEach(function (n) {
          var a = crew[n];
          if (!a) return;
          var c = sch.crew[n];
          a.hold(c.free);
          a.leave(c.free + 80 * speed, c.free + 700 * speed, SIDE[n] === 'L' ? s.offL : s.offR);
        });
      }
    });
  }

  function centred(el) {
    if (getComputedStyle(el).textAlign === 'center') return true;
    var p = el.parentElement;
    if (!p) return false;
    var a = el.getBoundingClientRect(), b = p.getBoundingClientRect();
    return Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) < 2;
  }

  window.Agents = {
    CREW: CREW,
    show: Show,
    auto: auto,
    glyphs: glyphs,
    tighten: tighten,
    ease: { clamp01: clamp01, prog: prog, inOut: inOut, drag: drag, out: out, back: back, px: px }
  };

  var main = document.querySelector('main');
  if (document.querySelector('[data-agent]') && !(main && main.getAttribute('data-agents') === 'manual')) auto();
})();
