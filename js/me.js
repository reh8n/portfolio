/*
 * Me page.
 *
 * 1. Entrance: a copy of the nav's "Rehan Ali" lifts out of the nav, flies to the middle of the
 *    screen growing toward you, then dissolves in a blur while the hero behind it sharpens.
 *    The nav keeps its own name the whole time. Any key, click, wheel or touch skips to the end.
 * 2. Scroll: the hero's frame sticks while the portrait sinks away and the rows of type slide
 *    apart, then the About section rises over it. Transforms and opacity only.
 * 3. Life: the portrait leans a little toward the pointer; the About pictures drift with scroll.
 * 4. Build: while the name flies, the agent cursors of js/agents.js lay the rows of wall text
 *    (Copy from the left, Pricing from the right), Layout draws the portrait in with a
 *    selection box, Polish slides it onto the centre line and sets the scroll hint down.
 */
(function () {
  'use strict';

  var body = document.body;
  var hero = document.querySelector('.me-hero');
  if (!hero) return;
  var stick = hero.querySelector('.me-stick');
  var rows = [].slice.call(hero.querySelectorAll('.me-row'));
  var portrait = hero.querySelector('.me-portrait');
  var tilt = hero.querySelector('.me-portrait-tilt');
  var cue = hero.querySelector('.me-cue');
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  var HOLD = { filter: 'blur(22px)', opacity: '0.5', transform: 'scale(1.04)' };

  function clearHold() { stick.style.filter = stick.style.opacity = stick.style.transform = ''; }

  // Take over from the CSS fallback in the same frame, so the hero never flashes sharp first.
  var entering = !calm && !!stick.animate && window.scrollY < 40;
  if (entering) { body.classList.add('me-entering'); stick.style.filter = HOLD.filter; stick.style.opacity = HOLD.opacity; stick.style.transform = HOLD.transform; }
  body.classList.add('me-live');

  // The cursors' build waits for the name to start flying (see the entrance below). Until then
  // the rows, the portrait and the hint stay hidden by css/me.css; ag-built shows them.
  var show = null;
  if (entering && window.Agents) {
    show = window.Agents.show({ manual: true, latest: 1500, plan: build, onFinish: function () { show = null; lastP = -1; schedule(); } });
    if (show.done) show = null;
  } else {
    body.classList.add('ag-built');
  }

  /* ---------- scroll ---------- */

  var pics = [].slice.call(document.querySelectorAll('.me-pic[data-depth]')).map(function (el) {
    return { el: el, par: el.querySelector('.me-par'), depth: parseFloat(el.getAttribute('data-depth')) || 0, top: 0, h: 0 };
  });
  var start = 0, span = 1, vh = window.innerHeight;
  var lastP = -1;
  var lean = { x: 0, y: 0, tx: 0, ty: 0 };
  var queued = false;

  var depthScale = 1;
  function measure() {
    vh = window.innerHeight;
    depthScale = window.innerWidth < 720 ? 0.5 : 1;   // gentler on phones, where the pictures sit close to the text
    var y = window.scrollY;
    start = hero.getBoundingClientRect().top + y;
    span = Math.max(hero.offsetHeight - stick.offsetHeight, 1);
    pics.forEach(function (p) {
      var r = p.el.getBoundingClientRect();
      p.top = r.top + y;
      p.h = r.height;
    });
    lastP = -1;
  }

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function smooth(a, b, v) { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); }

  function paintHero(p) {
    var q = clamp(p / 0.7);                  // the hero is cleared by about 70% of its run
    var fade = 1 - smooth(0.12, 1, q);
    var w = window.innerWidth;
    // At the top everything is as written (no inline styles), so css/me.css can hide the
    // rows, portrait and hint before the build without this undoing it.
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (calm) { row.style.opacity = q ? fade.toFixed(3) : ''; continue; }
      var dir = i % 2 ? 1 : -1;
      var x = dir * q * q * w * (0.34 + (i % 3) * 0.07);
      row.style.transform = q ? 'translate3d(' + x.toFixed(1) + 'px,0,0)' : '';
      row.style.opacity = q ? (1 - smooth(0.05, 0.9, q)).toFixed(3) : '';
    }
    if (calm) {
      portrait.style.opacity = q ? fade.toFixed(3) : '';
    } else {
      var sink = smooth(0, 1, q);
      portrait.style.transform = q ? 'translate3d(0,' + (sink * 38).toFixed(2) + '%,0) scale(' + (1 - sink * 0.22).toFixed(4) + ')' : '';
      portrait.style.opacity = q ? (1 - smooth(0.35, 1, q)).toFixed(3) : '';
    }
    if (cue) cue.style.opacity = p ? (1 - clamp(p * 8)).toFixed(3) : '';
  }

  function frame() {
    queued = false;
    var y = window.scrollY;
    var p = clamp((y - start) / span);
    // While the cursors build the hero it is theirs; any scroll ends the build first.
    if (p !== lastP && !show) { paintHero(p); lastP = p; }

    if (!calm) {
      for (var i = 0; i < pics.length; i++) {
        var pic = pics[i];
        var off = pic.top + pic.h / 2 - y - vh / 2;
        if (Math.abs(off) > vh * 1.5) continue;
        pic.par.style.transform = 'translate3d(0,' + (-off * pic.depth * depthScale).toFixed(1) + 'px,0)';
      }
    }

    // The portrait leans toward the pointer, eased.
    if (tilt && !calm) {
      lean.x += (lean.tx - lean.x) * 0.08;
      lean.y += (lean.ty - lean.y) * 0.08;
      if (Math.abs(lean.tx - lean.x) < 0.05 && Math.abs(lean.ty - lean.y) < 0.05) { lean.x = lean.tx; lean.y = lean.ty; }
      else schedule();
      tilt.style.transform = lean.x || lean.y ? 'translate3d(' + lean.x.toFixed(2) + 'px,' + lean.y.toFixed(2) + 'px,0)' : '';
    }
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  }

  measure();
  frame();
  window.addEventListener('scroll', schedule, { passive: true });
  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { measure(); schedule(); }, 100);
  });
  window.addEventListener('load', function () { measure(); schedule(); });

  if (finePointer && !calm && tilt) {
    window.addEventListener('pointermove', function (e) {
      if (lastP >= 1) return;
      lean.tx = (e.clientX / window.innerWidth - 0.5) * 22;
      lean.ty = (e.clientY / window.innerHeight - 0.5) * 10;
      schedule();
    }, { passive: true });
  }

  /* ---------- entrance ---------- */

  if (!entering) return;

  var navName = document.querySelector('.nav-name > span') || document.querySelector('.nav-name');
  var fly = null;

  function bail() {
    if (show) show.finish();
    clearHold();
    body.classList.remove('me-entering');
    if (fly) fly.remove();
  }
  if (!navName) { bail(); return; }

  var skipped = false;
  var wakers = [];
  function skip() { skipped = true; wakers.splice(0).forEach(function (w) { w(); }); }
  function wait(ms) {
    return new Promise(function (resolve) {
      if (skipped) return resolve();
      var id = setTimeout(resolve, ms);
      wakers.push(function () { clearTimeout(id); resolve(); });
    });
  }
  function play(el, keyframes, options) {
    var a = el.animate(keyframes, options);
    if (skipped) a.finish(); else wakers.push(function () { a.finish(); });
    return a.finished.catch(function () {});
  }
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (type) {
    window.addEventListener(type, skip, { once: true, passive: true });
  });

  function ready() {
    var fonts = document.fonts && document.fonts.load ? document.fonts.load('700 100px Prompt').catch(function () {}) : Promise.resolve();
    var img = portrait.querySelector('img');
    var picture = img && !img.complete ? new Promise(function (r) { img.onload = img.onerror = r; }) : Promise.resolve();
    return Promise.race([Promise.all([fonts, picture]), wait(700)]);
  }

  ready().then(function () {
    fly = document.createElement('div');
    fly.className = 'me-fly';
    fly.setAttribute('aria-hidden', 'true');
    var word = document.createElement('span');
    word.textContent = navName.textContent;
    fly.appendChild(word);
    body.appendChild(fly);
    if (show && !skipped) show.start();
    else if (show) show.finish();

    // From the nav's name to the middle of the screen, growing toward you.
    var from = navName.getBoundingClientRect();
    var to = word.getBoundingClientRect();
    var s0 = parseFloat(getComputedStyle(navName).fontSize) / parseFloat(getComputedStyle(word).fontSize);
    var dx = (from.left + from.width / 2) - (to.left + to.width / 2);
    var dy = (from.top + from.height / 2) - (to.top + to.height / 2);
    var mid = s0 + (1 - s0) * 0.26;
    return play(word, [
      { transform: 'translate3d(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px,0) scale(' + s0.toFixed(4) + ')', easing: 'cubic-bezier(.55,0,.35,1)' },
      { transform: 'translate3d(' + (dx * 0.16).toFixed(2) + 'px,' + (dy * 0.16).toFixed(2) + 'px,0) scale(' + mid.toFixed(4) + ')', offset: 0.54, easing: 'cubic-bezier(.25,.5,.3,1)' },
      { transform: 'translate3d(0,0,0) scale(1)' }
    ], { duration: 1350, fill: 'forwards' }).then(function () {
      return wait(220);
    }).then(function () {
      // The name dissolves as the hero comes into focus behind it.
      var held = [{ filter: HOLD.filter, opacity: +HOLD.opacity, transform: HOLD.transform }, { filter: 'blur(0px)', opacity: 1, transform: 'none' }];
      clearHold();
      var focus = play(stick, held, { duration: 1100, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'backwards' });
      var gone = play(word, [
        { filter: 'blur(0px)', opacity: 1, transform: 'scale(1)' },
        { filter: 'blur(18px)', opacity: 0, transform: 'scale(1.16)' }
      ], { duration: 900, easing: 'cubic-bezier(.4,0,.7,.4)', fill: 'forwards' });
      return Promise.all([focus, gone]);
    });
  }).then(function () {
    if (fly) fly.remove();
    fly = null;
    body.classList.remove('me-entering');
  }).catch(bail);

  /* ---------- the build (js/agents.js): times are ms from the start of the name's flight ---------- */

  function build(s) {
    var E = window.Agents.ease;
    var vw = s.vw, vh = s.vh;
    // Measure the hero as it will be, not as it is now (held a little larger while blurred).
    var held = stick.style.transform;
    stick.style.transform = 'none';
    var rowBoxes = rows.map(function (r) { return s.box(r); });
    var P = s.box(portrait);
    var img = portrait.querySelector('img');
    var C = cue ? s.box(cue) : null;
    stick.style.transform = held;

    // The layer follows the hero's own scale, so selections stay on what they select.
    s.layer.style.transformOrigin = '50% 60%';
    s.track(function () {
      var m = getComputedStyle(stick).transform;
      s.layer.style.transform = m && m !== 'none' ? m : '';
    });

    var copy = s.agent('Copy');
    var pricing = s.agent('Pricing');
    var layout = s.agent('Layout');
    var polish = s.agent('Polish');

    /* Copy lays the odd rows from the left, Pricing the even ones from the right. */
    var shown = [];
    rowBoxes.forEach(function (b, i) { if (b.y < vh && b.h) shown.push(i); });
    var STEP = 85, DUR = 640, R0 = 960;
    var firstL = true, firstR = true;
    shown.forEach(function (i, k) {
      var row = rows[i], b = rowBoxes[i];
      var t0 = R0 + k * STEP;
      var fromLeft = k % 2 === 0;
      var a = fromLeft ? copy : pricing;
      var y = Math.min(b.y + b.h * .55, vh - 30);
      var x = fromLeft ? Math.max(18, vw * .04) : vw - Math.max(30, vw * .05);
      if (fromLeft ? firstL : firstR) {
        a.at(Math.max(0, t0 - 520), fromLeft ? s.offL : s.offR, y);
        if (fromLeft) firstL = false; else firstR = false;
      }
      a.at(t0, x, y, { bend: .06 });
      a.down(t0, t0 + 90);
      s.touch(row);
      s.track(function (t) {
        var p = E.out(E.prog(t, t0, DUR)), cut = ((1 - p) * 100).toFixed(2) + '%';
        row.style.clipPath = p >= 1 ? '' : fromLeft ? 'inset(-20% ' + cut + ' -20% 0)' : 'inset(-20% 0 -20% ' + cut + ')';
      });
    });
    // Rows below the screen were never hidden for long; they are simply there.
    var endRows = R0 + shown.length * STEP;
    copy.hold(endRows + 60);
    copy.leave(endRows + 120, endRows + 720, s.offL);
    pricing.hold(endRows + 140);
    pricing.leave(endRows + 200, endRows + 800, s.offR);

    /* Layout draws the portrait in, a little out of line. */
    var DX = -Math.min(44, P.w * .07);
    var bottom = Math.min(P.y + P.h, vh) - 14;
    layout.at(700, s.offL, P.y + P.h * .3);
    s.marquee(portrait, layout, { box: P, radius: 0, from: { x: P.x, y: P.y }, to: { x: P.x + P.w, y: bottom }, t0: 1250, t1: 1980, keep: 420 });
    layout.hold(2100);
    layout.leave(2160, 2760, s.offL);

    /* Polish slides it onto the centre line, then sets the scroll hint down. */
    var face = { x: P.x + P.w / 2, y: P.y + P.h * .42 };
    polish.at(1500, s.offR, face.y);
    var n0 = 2250, n1 = 2700;
    s.nudge(img, polish, { dx: DX, t0: n0, t1: n1, grab: face,
      guide: { x: vw / 2, top: P.y - 10, height: Math.min(P.h, vh - P.y) + 10, label: 'centred' } });
    var end = n1 + 300;
    if (C && C.w) {
      s.place(cue, polish, { box: C, t0: n1 + 380, t1: n1 + 800, keep: 380 });
      end = n1 + 980;
    }
    polish.hold(end);
    polish.leave(end + 80, end + 680, s.offR);
  }
})();
