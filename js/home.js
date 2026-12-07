/*
 * Home page: the curved carousel and the opening sequence.
 *
 * Carousel: every tile is cut into vertical strips. Each frame, a strip's place along the
 * band (in px) becomes an angle on the inside of a cylinder, so the middle of the screen is
 * flat and far and the edges swing toward you. Nothing is tied to the DOM order, so the band
 * loops for ever.
 */
(function () {
  'use strict';
  window.__home = true;       // tells the failsafe in the page head that this file arrived

  var root = document.documentElement;
  var stage = document.querySelector('.stage');
  var band = stage && stage.querySelector('.band');
  if (!band) return;
  var links = [].slice.call(band.querySelectorAll('.tile'));
  if (!links.length) return;

  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var RATIO = 1.6;            // tile width / height
  var MAX_ANGLE = 1.02;       // radians either side of centre that are drawn
  var TAU = Math.PI * 2;

  var g = { W: 0, tileW: 0, tileH: 0, gap: 0, pitch: 0, total: 0, R: 0, strips: 0, stripW: 0 };
  var offset = 0;             // how far the band has travelled, px
  var speed = 0;              // px per second, positive moves the pictures left
  var drift = 0;              // the resting speed
  var glide = null;           // an offset we are easing toward (keyboard, focus)
  var enterShift = 0;         // pushes the whole band off to the right during the entrance
  var paused = false;         // pointer resting on a tile
  var drag = null;
  var tiles = [];

  /* ---------- build ---------- */

  links.forEach(function (a, index) {
    var img = a.querySelector('img');
    var label = a.querySelector('.tile-name');
    a.setAttribute('draggable', 'false');
    // One copy of the picture's address per tile; every strip reads it from here.
    a.style.setProperty('--img', 'url("' + (img.currentSrc || img.src) + '")');
    tiles.push({ a: a, src: img.currentSrc || img.src, label: label, index: index, strips: [], shown: true, labelShown: true });
  });

  function measure() {
    var W = stage.clientWidth, H = stage.clientHeight;
    var small = W < 720;
    var tileW = small ? Math.min(W * 0.74, 340) : Math.min(Math.max(W * 0.38, 380), 660);
    // Edges of the band are about 1.5 times taller than the middle; keep them inside the stage.
    tileW = Math.min(tileW, (H - 70) / 1.62 * RATIO);
    var strips = small ? 12 : 18;
    var k = W / 1440;
    g.W = W;
    g.tileW = Math.round(tileW);
    g.tileH = Math.round(tileW / RATIO);
    g.gap = Math.round(small ? 16 : 26 * Math.max(k, 0.8));
    g.pitch = g.tileW + g.gap;
    g.total = g.pitch * tiles.length;
    g.R = Math.max(700 * k, small ? 300 : 520);
    g.P = g.R * 0.86;
    g.strips = strips;
    g.stripW = g.tileW / strips;
    drift = calm ? 0 : Math.max(26, 44 * k);
    stage.style.perspective = g.P.toFixed(1) + 'px';
    stage.style.setProperty('--tile-r', (small ? 9 : 14) + 'px');
  }

  function build() {
    tiles.forEach(function (t) {
      t.strips.forEach(function (s) { s.el.remove(); });
      t.strips = [];
      for (var i = 0; i < g.strips; i++) {
        var el = document.createElement('span');
        el.className = 'strip' + (i === 0 ? ' is-first' : '') + (i === g.strips - 1 ? ' is-last' : '');
        var w = g.stripW + (i === g.strips - 1 ? 0 : 0.8);     // a hair of overlap hides the seams
        el.style.cssText =
          'width:' + w.toFixed(2) + 'px;height:' + g.tileH + 'px;' +
          'margin:' + (-g.tileH / 2) + 'px 0 0 ' + (-g.stripW / 2).toFixed(2) + 'px;' +
          'background-size:' + g.tileW + 'px ' + g.tileH + 'px;' +
          'background-position:' + (-i * g.stripW).toFixed(2) + 'px 0;';
        t.a.insertBefore(el, t.label);
        t.strips.push({ el: el, at: t.index * g.pitch + (i + 0.5) * g.stripW, shown: true });
      }
      t.label.style.width = g.tileW + 'px';
      t.label.style.marginLeft = (-g.tileW / 2) + 'px';
      t.label.style.marginTop = (g.tileH / 2 + 12) + 'px';
      t.centre = t.index * g.pitch + g.tileW / 2;
    });
  }

  /* ---------- draw ---------- */

  function wrap(u) {
    u = ((u % g.total) + g.total) % g.total;
    return u > g.total / 2 ? u - g.total : u;
  }

  function place(el, u, state) {
    var angle = u / g.R;
    var on = angle > -MAX_ANGLE && angle < MAX_ANGLE;
    if (on !== state.shown) { el.style.display = on ? '' : 'none'; state.shown = on; }
    if (!on) return;
    var x = g.R * Math.sin(angle);
    var z = g.R * (1 - Math.cos(angle));
    el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,' + z.toFixed(2) + 'px) rotateY(' + (-angle).toFixed(4) + 'rad)';
  }

  var labelState = [];
  function draw() {
    for (var t = 0; t < tiles.length; t++) {
      var tile = tiles[t];
      for (var i = 0; i < tile.strips.length; i++) {
        var s = tile.strips[i];
        place(s.el, wrap(s.at - offset) + enterShift, s);
      }
      labelState[t] = labelState[t] || { shown: true };
      place(tile.label, wrap(tile.centre - offset) + enterShift, labelState[t]);
    }
  }

  /* ---------- motion ---------- */

  var last = 0;
  var lampFrom = null;
  function frame(now) {
    var dt = Math.min((now - last) / 1000 || 0, 0.05);
    last = now;
    var auto = 0;
    if (drag) {
      // the pointer is in charge
    } else if (glide !== null) {
      var d = glide - offset;
      offset += d * (1 - Math.exp(-dt * 7));
      speed = 0;
      if (Math.abs(d) < 0.4) { offset = glide; glide = null; }
    } else {
      var want = paused ? 0 : drift;
      speed += (want - speed) * (1 - Math.exp(-dt * 2.6));
      offset += speed * dt;
      auto = want * dt;
    }
    // The lamp swings the way the band was pushed. The slow drift on its own does not count.
    if (window.__lamp && lampFrom !== null) window.__lamp.push(-(offset - lampFrom - auto));
    lampFrom = offset;
    draw();
    requestAnimationFrame(frame);
  }

  function nearest() {
    var best = 0, bestD = Infinity;
    tiles.forEach(function (t, i) {
      var d = Math.abs(wrap(t.centre - offset));
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }
  function glideTo(i) {
    var t = tiles[((i % tiles.length) + tiles.length) % tiles.length];
    glide = offset + wrap(t.centre - offset);
  }

  /* ---------- input ---------- */

  stage.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, moved: false, v: 0, t: e.timeStamp };
    glide = null;
  });
  stage.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) { endDrag(e); return; }   // released somewhere we did not hear about
    var dx = e.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.startX) < 6) return;
      if (e.pointerType !== 'mouse' && Math.abs(e.clientY - drag.y) > Math.abs(e.clientX - drag.startX)) { drag = null; return; }  // a vertical scroll
      drag.moved = true;
      stage.classList.add('is-dragging');
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* already gone */ }
    }
    var dtm = Math.max(e.timeStamp - drag.t, 1);
    offset -= dx;
    drag.v = drag.v * 0.6 + (-dx / dtm * 1000) * 0.4;
    drag.x = e.clientX;
    drag.t = e.timeStamp;
  });
  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    if (drag.moved) {
      speed = Math.max(-3200, Math.min(3200, e && e.timeStamp - drag.t > 120 ? 0 : drag.v));
      justDragged = true;
      setTimeout(function () { justDragged = false; }, 0);
    }
    stage.classList.remove('is-dragging');
    drag = null;
  }
  var justDragged = false;
  stage.addEventListener('pointerup', endDrag);
  window.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  // A drag that ends on a tile must not open it.
  stage.addEventListener('click', function (e) { if (justDragged) { e.preventDefault(); e.stopPropagation(); } }, true);
  stage.addEventListener('dragstart', function (e) { e.preventDefault(); });

  stage.addEventListener('wheel', function (e) {
    var dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return;   // leave vertical scrolling alone
    e.preventDefault();
    glide = null;
    offset += dx;
  }, { passive: false });

  tiles.forEach(function (t, i) {
    t.a.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') paused = true; });
    t.a.addEventListener('pointerleave', function () { paused = false; });
    t.a.addEventListener('focus', function () { if (t.a.matches(':focus-visible')) glideTo(i); });
  });
  stage.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    var next = nearest() + (e.key === 'ArrowRight' ? 1 : -1);
    glideTo(next);
    tiles[((next % tiles.length) + tiles.length) % tiles.length].a.focus({ preventScroll: true });
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var before = g.pitch || 1;
      measure();
      offset = offset / before * g.pitch;      // keep the same picture in the middle
      if (glide !== null) glide = glide / before * g.pitch;
      build();
    }, 120);
  });

  /* ---------- start ---------- */

  measure();
  // Start with the first picture sitting just left of centre, the second arriving on the right.
  offset = g.tileW / 2 + g.pitch * 0.5 - g.pitch;
  build();
  stage.classList.add('is-live');
  draw();
  requestAnimationFrame(function (now) { last = now; requestAnimationFrame(frame); });

  /** The band sweeps in along the curve from the right edge. */
  function enter() {
    var from = g.total / 2 + g.R * MAX_ANGLE;     // far enough that nothing is on screen
    var start = performance.now();
    var length = 1900;
    enterShift = from;
    speed = drift * 9;
    (function step(now) {
      var p = Math.min((now - start) / length, 1);
      var eased = 1 - Math.pow(1 - p, 4.2);
      enterShift = from * (1 - eased);
      if (p < 1) requestAnimationFrame(step); else enterShift = 0;
    })(start);
  }

  /* ---------- the opening sequence ---------- */

  if (!root.classList.contains('intro-pending')) return;

  var name = document.querySelector('.intro-name');
  var navName = document.querySelector('.nav-name');
  var navBg = document.querySelector('.nav-bg');
  var navLinks = [].slice.call(document.querySelectorAll('.nav-link'));
  var lamp = document.querySelector('.lamp');
  var foot = [].slice.call(document.querySelectorAll('.home-foot > *'));

  if (!name || !navName || !name.animate) { root.classList.remove('intro-pending'); return; }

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
    var pictures = tiles.slice(0, 4).map(function (t) {
      return new Promise(function (resolve) { var im = new Image(); im.onload = im.onerror = resolve; im.src = t.src; });
    });
    return Promise.race([Promise.all([fonts].concat(pictures)), new Promise(function (r) { setTimeout(r, 1600); })]);
  }

  // Hide the band until its cue, so no picture shows behind the name.
  enterShift = 1e6;

  ready().then(function () {
    // 1. Out of the blur.
    return play(name, [
      { opacity: 0, filter: 'blur(34px)', transform: 'scale(1.1)' },
      { opacity: 1, filter: 'blur(9px)', transform: 'scale(1.035)', offset: 0.55 },
      { opacity: 1, filter: 'blur(0px)', transform: 'scale(1)' }
    ], { duration: 1700, easing: 'cubic-bezier(.3,.6,.25,1)', fill: 'forwards' });
  }).then(function () {
    return wait(520);
  }).then(function () {
    // 2. Back in z-space: it falls away from you first, then settles into the nav.
    var from = name.getBoundingClientRect();
    var slot = (navName.firstElementChild || navName).getBoundingClientRect();
    var scale = parseFloat(getComputedStyle(navName).fontSize) / parseFloat(getComputedStyle(name).fontSize);
    var dx = (slot.left + slot.width / 2) - (from.left + from.width / 2);
    var dy = (slot.top + slot.height / 2) - (from.top + from.height / 2);
    var mid = 1 + (scale - 1) * 0.74;
    return play(name, [
      { transform: 'translate3d(0,0,0) scale(1)', easing: 'cubic-bezier(.6,0,.75,.5)' },
      { transform: 'translate3d(' + (dx * 0.16).toFixed(2) + 'px,' + (dy * 0.16).toFixed(2) + 'px,0) scale(' + mid.toFixed(4) + ')', offset: 0.46, easing: 'cubic-bezier(.2,.6,.2,1)' },
      { transform: 'translate3d(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px,0) scale(' + scale.toFixed(4) + ')' }
    ], { duration: skipped ? 1 : 1250, fill: 'forwards' });
  }).then(function () {
    // 3. The name is home. Everything else arrives around it.
    var quick = skipped;
    var o = function (duration, delay, easing) {
      return { duration: quick ? 1 : duration, delay: quick ? 0 : delay, easing: easing || 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' };
    };
    navBg.animate([{ opacity: 0, transform: 'scaleX(.3)' }, { opacity: 1, transform: 'scaleX(1)' }], o(800, 0));
    var middle = (navLinks.length - 1) / 2;
    navLinks.forEach(function (link, i) {
      var side = i < middle ? 1 : -1;                       // slide out from under the name
      var rank = Math.floor(Math.abs(i - middle));
      link.animate([
        { opacity: 0, transform: 'translateX(' + (side * 26) + 'px) scale(.6)' },
        { opacity: 1, transform: 'translateX(0) scale(1)' }
      ], o(620, 140 + rank * 80));
    });
    if (lamp) {
      lamp.animate([
        { transform: 'translateY(-130%)', easing: 'cubic-bezier(.5,0,.8,.6)' },
        { transform: 'translateY(14px)', offset: 0.52, easing: 'cubic-bezier(.3,.8,.4,1)' },
        { transform: 'translateY(-5px)', offset: 0.78, easing: 'ease-in-out' },
        { transform: 'translateY(0)' }
      ], o(1050, 420, 'linear'));
    }
    foot.forEach(function (el, i) {
      el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], o(800, 1250 + i * 130));
    });
    root.classList.remove('intro-pending');
    root.classList.add('intro-done');
    if (quick) { enterShift = 0; return; }
    setTimeout(enter, 260);
  }).catch(function () {
    // Whatever went wrong, never leave the page hidden.
    root.classList.remove('intro-pending');
    enterShift = 0;
  });
})();
