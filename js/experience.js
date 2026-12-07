/*
 * Experience page: a date line across the top, a DNA carousel of roles in the middle, and a
 * dialog that brings one role up close.
 *
 * One fractional position `pos` says where everything is: 2.5 means halfway between roles 2
 * and 3. Every frame each card's distance from pos becomes a place on a double helix (the
 * maths of the Framer "DNA carousel": a sine wave up and down, alternate cards on opposite
 * strands, a cosine pushing cards back in depth and turning them), and the date line slides
 * so the current role's date sits in the middle. The roles run oldest to newest, left to right,
 * and the ring wraps round as in the original: past the newest role come the oldest again, with
 * a break in the date line where the years start over.
 *
 * Motion: a drag moves pos directly; on release it coasts (inertia) and then snaps to the
 * nearest role. Each frame the lamp is told how far the cards just moved, so it swings.
 *
 * There is no entrance of its own: the first screen is in its final state as soon as this file
 * runs (the page-to-page slide on <main> in site.css is the only entrance).
 *
 * Without this file the page is a plain list of the roles (see experience.css).
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var first = document.querySelector('.xp-first');
  var carousel = first && first.querySelector('.xp-carousel');
  var track = carousel && carousel.querySelector('.xp-track');
  if (!track) return;
  // The page lists roles newest first; the carousel runs oldest to newest, left to right.
  var slides = [].slice.call(track.querySelectorAll('.xp-slide')).reverse();
  var count = slides.length;
  if (!count) return;

  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The defaults of the original component, for a 220 x 300 card. Sizes scale with the card.
  var BASE_W = 220, BASE_H = 300;
  var GAP = 26, CURVE_DEPTH = 170, CURVE_HEIGHT = 55, HELIX = 90, PERSPECTIVE = 1100;
  var ROTATION = 32, TILT = 10, BLUR = 5, CHROMA = 5;
  var INACTIVE_SCALE = 0.78, INACTIVE_OPACITY = 0.42;
  var SENSITIVITY = 1.35, INERTIA = 0.93, SNAP = 0.18;
  var MAX_SEEN = Math.max(3, Math.ceil(count / 2));   // distance at which blur and fringe are full
  var FADE_FROM = 2.4, FADE_TO = 3.4;                 // cards further out than this fade away
  // Blur and the colour fringe are drawn on the near neighbours only: per-frame filters on
  // every card are slow in Safari.
  var FILTER_REACH = 2.6;

  var k = 1;                  // card scale against the original 220 x 300
  var lift = 1;               // the helix's height against the original (measure)
  var cardW = 0, cardH = 0, step = 0, tickGap = 180;
  var pos = count - 1;        // starts on the newest role
  var vel = 0;                // cards per second
  var target = null;          // a role picked by click, key or date; null means snap to nearest
  var current = -1;
  var drag = null;
  var raf = 0, lastT = 0;
  var lastPainted = null;     // for the lamp: where the cards were last frame
  var opened = null;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mod(n) { return ((n % count) + count) % count; }
  /** n folded to the shorter way round the ring: -count/2 .. count/2. */
  function fold(n) { n = mod(n); return n > count / 2 ? n - count : n; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  /* ---------- build ---------- */

  var stage = document.createElement('div');
  stage.className = 'xp-stage';
  carousel.insertBefore(stage, track);
  stage.appendChild(track);
  slides.forEach(function (slide) { track.appendChild(slide); });   // oldest first in the DOM too

  var live = document.createElement('p');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  carousel.appendChild(live);

  var data = slides.map(function (slide, i) {
    var card = slide.querySelector('.xp-card');
    var img = card.querySelector('img');
    var text = slide.querySelector('.xp-text');
    var name = text.querySelector('.xp-name').textContent;
    var when = text.querySelector('.xp-when').textContent;
    var where = text.querySelector('.xp-where').textContent;
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', 'slide');
    slide.setAttribute('aria-label', (i + 1) + ' of ' + count + ': ' + name);
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '-1');
    var d = { slide: slide, card: card, img: img, text: text, name: name, when: when, where: where, id: slide.id, short: slide.getAttribute('data-short') || when, shown: true, filter: '' };
    if (img) {
      img.setAttribute('draggable', 'false');
      img.loading = 'eager';
      var missing = function () { card.classList.add('is-nopic'); d.nopic = true; };
      if (img.complete && !img.naturalWidth) missing();
      img.addEventListener('error', missing);
    } else {
      card.classList.add('is-nopic');
      d.nopic = true;
    }
    var badge = document.createElement('span');
    badge.className = 'xp-open-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>';
    card.appendChild(badge);
    return d;
  });

  // The date line.
  var time = document.createElement('nav');
  time.className = 'xp-time';
  time.setAttribute('aria-label', 'Timeline of roles');
  time.innerHTML = '<ol class="xp-time-list"></ol>';
  var list = time.firstChild;
  data.forEach(function (d, i) {
    var li = document.createElement('li');
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'xp-tick';
    b.setAttribute('aria-label', d.name + ', ' + d.when);
    b.innerHTML = '<span class="xp-tick-date"></span><span class="xp-tick-dot" aria-hidden="true"></span>';
    b.firstChild.textContent = d.short;
    b.tabIndex = -1;
    b.addEventListener('click', function () { goTo(i); });
    li.appendChild(b);
    list.appendChild(li);
    d.tickItem = li;
    d.tick = b;
  });
  carousel.insertBefore(time, stage);

  /* ---------- size ---------- */

  /**
   * Where card i sits at distance `distance` from the middle, for a card scale of 1 (paint
   * multiplies the lengths by k). `lift` scales the helix up and down: 1 is the original.
   */
  function place(distance, i, lift) {
    var ad = Math.abs(distance);
    var phase = distance * Math.PI * 0.48;
    var wave = Math.sin(phase);
    var depthWave = Math.cos(phase);
    var strand = i % 2 === 0 ? 1 : -1;
    var active = easeOutCubic(clamp(1 - ad, 0, 1));
    return {
      ad: ad,
      wave: wave,
      depthWave: depthWave,
      active: active,
      y: (wave * CURVE_HEIGHT * strand + strand * HELIX * Math.cos(phase * 0.5) * 0.5) * lift,
      z: depthWave * CURVE_DEPTH,
      rx: wave * TILT * 0.35,
      ry: depthWave * ROTATION * strand,
      rz: wave * TILT * strand,
      scale: (INACTIVE_SCALE + (1 - INACTIVE_SCALE) * active) * (0.88 + clamp((depthWave + 1) / 2, 0, 1) * 0.12),
      fade: clamp((FADE_TO - ad) / (FADE_TO - FADE_FROM), 0, 1)
    };
  }

  /**
   * How far above or below the middle of the stage any visible card reaches, at k = 1 and the
   * given lift: at rest on a role, or (moving) anywhere in the turn from one role to the next. The stage has a perspective but
   * the cards are not its children, so they are drawn flat: a card's height on screen is its
   * corners turned and scaled, with no foreshortening.
   */
  function reach(lift, moving) {
    var R = Math.PI / 180, most = 0;
    for (var parity = 0; parity < 2; parity++) {
      for (var p = 0; p <= (moving ? 1.0001 : 0); p += 0.1) {
        for (var n = -3; n <= 4; n++) {
          var c = place(n - p, n + parity, lift);
          if (c.fade < 0.05) continue;
          var hover = c.ad < 0.5 ? 1.015 : 1;          // the middle card lifts a little on hover
          var hw = BASE_W / 2 * c.scale * hover, hh = BASE_H / 2 * c.scale * hover;
          var cz = Math.cos(c.rz * R), sz = Math.sin(c.rz * R);
          var cy = Math.cos(c.ry * R), sy = Math.sin(c.ry * R);
          var cx = Math.cos(c.rx * R), sx = Math.sin(c.rx * R);
          for (var q = 0; q < 4; q++) {
            var px = q & 1 ? hw : -hw, py = q & 2 ? hh : -hh;
            var x1 = px * cz - py * sz, y1 = px * sz + py * cz;    // rotateZ
            var z2 = -x1 * sy;                                    // rotateY (x no longer needed)
            var y3 = y1 * cx - z2 * sx;                           // rotateX
            most = Math.max(most, Math.abs(c.y + y3) + (hover > 1 ? 5 : 0));
          }
        }
      }
    }
    return most;
  }

  function measure() {
    var W = root.clientWidth;
    var H = stage.clientHeight || window.innerHeight * 0.6;
    // As wide as the screen allows (a third of a wide screen, most of a phone). The helix
    // flattens, down to 15% of its height, so the cards can fill the stage top to bottom: at
    // rest they stay inside it, and while turning they may pass up to 16px past its edges.
    var wide = clamp(0.34 + (1000 - W) * 0.0011, 0.34, 0.8);
    var want = Math.min((W * wide) / BASE_W, 2.6);
    var room = H / 2 - 4;
    function fit(l) { return Math.min(room / reach(l, false), (room + 16) / reach(l, true)); }
    lift = 1;
    while (lift > 0.15 && fit(lift) < want) lift = Math.round((lift - 0.05) * 100) / 100;
    k = Math.max(0.5, Math.min(want, fit(lift)));
    cardW = Math.round(BASE_W * k);
    cardH = Math.round(BASE_H * k);
    step = (cardW + GAP * k) * 0.72;
    stage.style.perspective = Math.round(PERSPECTIVE * k) + 'px';
    carousel.style.setProperty('--xp-w', cardW + 'px');
    carousel.style.setProperty('--xp-h', cardH + 'px');
    tickGap = Math.round(clamp(W * 0.15, 112, 250));
    time.style.setProperty('--xp-gap', tickGap + 'px');
  }

  /* ---------- paint ---------- */

  function paint() {
    for (var i = 0; i < count; i++) {
      var d = data[i];
      var distance = fold(i - pos);
      var c = place(distance, i, lift);
      var ad = c.ad, active = c.active, fade = c.fade;
      var show = fade > 0.001;
      if (show !== d.shown) { d.slide.style.visibility = show ? '' : 'hidden'; d.shown = show; }
      d.tickItem.style.transform = 'translateX(' + (distance * tickGap).toFixed(2) + 'px)';
      if (!show) continue;

      var opacity = (INACTIVE_OPACITY + (1 - INACTIVE_OPACITY) * active) * fade;
      d.slide.style.transform =
        'translate(-50%,-50%) translate3d(' + (distance * step).toFixed(2) + 'px,' + (c.y * k).toFixed(2) + 'px,' + (c.z * k).toFixed(2) + 'px) ' +
        'rotateX(' + c.rx.toFixed(3) + 'deg) rotateY(' + c.ry.toFixed(3) + 'deg) ' +
        'rotateZ(' + c.rz.toFixed(3) + 'deg) scale(' + c.scale.toFixed(4) + ')';
      d.slide.style.opacity = opacity.toFixed(3);
      d.slide.style.zIndex = Math.round(100 - ad * 10 + c.depthWave * 4);

      // Far cards go soft, with a red and blue fringe. Rounded so the filter string changes
      // only a few times on the way, not every frame.
      var filter = '';
      if (!calm && ad > 0.35 && ad < FILTER_REACH) {
        var amount = clamp(ad / MAX_SEEN, 0, 1) * (1 - active);
        var blur = Math.round(BLUR * amount * 4) / 4;
        var chroma = Math.round(CHROMA * amount * Math.min(k, 1.4) * 2) / 2;
        if (blur > 0 || chroma > 0) {
          filter = 'blur(' + blur + 'px)';
          if (chroma > 0) filter += ' drop-shadow(' + (-chroma) + 'px 0 0 rgba(255,0,70,.42)) drop-shadow(' + chroma + 'px 0 0 rgba(0,170,255,.42))';
        }
      }
      if (filter !== d.filter) { d.slide.style.filter = filter; d.filter = filter; }
    }

    // The lamp swings the way the cards moved: right is positive.
    if (lastPainted !== null && window.__lamp) {
      var moved = -(pos - lastPainted) * step;
      if (Math.abs(moved) > 0.01) window.__lamp.push(moved);
    }
    lastPainted = pos;

    var now = mod(Math.round(pos));
    if (now !== current) setCurrent(now);
  }

  function setCurrent(i) {
    var focused = document.activeElement;
    var cardFocus = current >= 0 && focused === data[current].card;
    var tickFocus = current >= 0 && focused === data[current].tick;
    current = i;
    data.forEach(function (d, j) {
      var on = j === i;
      d.card.setAttribute('tabindex', on ? '0' : '-1');
      d.card.setAttribute('aria-label', (on ? 'Open ' : 'Show ') + d.name + ', ' + d.where + ', ' + d.when);
      d.slide.classList.toggle('is-current', on);
      if (on) d.slide.removeAttribute('aria-hidden'); else d.slide.setAttribute('aria-hidden', 'true');
      d.tick.tabIndex = on ? 0 : -1;
      d.tickItem.classList.toggle('is-past', j < i);   // the line is dark from the first role up to this one
      if (on) d.tick.setAttribute('aria-current', 'true'); else d.tick.removeAttribute('aria-current');
    });
    live.textContent = data[i].name + ', ' + data[i].where + ', ' + data[i].when;
    // Arrow keys carry focus along, so the next Enter acts on what is in the middle.
    if (cardFocus) data[i].card.focus({ preventScroll: true });
    if (tickFocus) data[i].tick.focus({ preventScroll: true });
  }

  /* ---------- motion ---------- */

  function frame(t) {
    raf = 0;
    if (drag && drag.moved) { lastT = t; return; }
    var dt = clamp((t - (lastT || t)) / 1000, 0, 0.05);
    lastT = t;
    if (target === null && Math.abs(vel) > 1e-4) {
      pos += vel * dt;
      vel *= Math.pow(INERTIA, dt * 60);
    }
    var settled = false;
    if (target !== null || Math.abs(vel) < 0.025) {
      var goal = target !== null ? target : Math.round(pos);
      var diff = goal - pos;
      pos += diff * (1 - Math.exp(-SNAP * 60 * dt));
      if (Math.abs(diff) < 5e-4) { pos = goal; vel = 0; target = null; settled = true; }
    }
    paint();
    // Keep pos small so it never loses precision after a lot of spinning.
    if (settled) { pos = mod(pos); lastPainted = pos; }
    if (!settled) raf = requestAnimationFrame(frame);
  }

  function run() {
    if (raf) return;
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }

  /** Settle on a position (any number; the ring wraps). */
  function settleTo(t) {
    vel = 0;
    if (calm) { target = null; pos = mod(Math.round(t)); lastPainted = null; paint(); return; }
    target = t;
    run();
  }

  /** Role i to the middle, the shorter way round. */
  function goTo(i) {
    var from = target !== null ? target : pos;
    settleTo(from + fold(i - from));
  }

  function nudge(n) { settleTo((target !== null ? target : Math.round(pos)) + n); }

  /** Stop at once on the nearest role (before the dialog measures a card). */
  function land() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    pos = mod(Math.round(target !== null ? target : pos));
    lastPainted = pos;
    target = null;
    vel = 0;
    paint();
  }

  /* ---------- drag ---------- */

  stage.addEventListener('pointerdown', function (e) {
    if (opened || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, startPos: pos, lastX: e.clientX, lastT: e.timeStamp, v: 0, moved: false };
  });

  stage.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.startX;
    if (!drag.moved) {
      if (Math.abs(dx) < 6) return;
      if (Math.abs(e.clientY - drag.startY) > Math.abs(dx)) { drag = null; return; }   // a vertical swipe scrolls the page
      drag.moved = true;
      drag.startX = e.clientX;          // no jump when the drag kicks in
      drag.startPos = pos;
      drag.lastX = e.clientX;
      drag.lastT = e.timeStamp;
      target = null;
      vel = 0;
      stage.classList.add('is-dragging');
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
      dx = 0;
    }
    var travel = (cardW + GAP * k);
    pos = drag.startPos - dx / travel * SENSITIVITY;
    var dt = Math.max(e.timeStamp - drag.lastT, 1) / 1000;
    var v = -((e.clientX - drag.lastX) / travel) / dt * SENSITIVITY;
    drag.v = drag.v * 0.72 + v * 0.28;
    drag.lastX = e.clientX;
    drag.lastT = e.timeStamp;
    paint();
  });

  var justDragged = false;
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    drag = null;
    stage.classList.remove('is-dragging');
    if (!d.moved) return;
    // A pointer that stopped before letting go throws nothing.
    vel = calm || e.timeStamp - d.lastT > 100 ? 0 : clamp(d.v, -30, 30);
    if (calm) settleTo(Math.round(pos));
    else run();
    justDragged = true;
    setTimeout(function () { justDragged = false; }, 0);
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('lostpointercapture', function (e) { if (e.target === stage && drag && drag.moved) endDrag(e); });
  stage.addEventListener('dragstart', function (e) { e.preventDefault(); });

  // Opening happens on click, not pointerup, so a drag that ends over a card opens nothing.
  stage.addEventListener('click', function (e) {
    if (justDragged || opened) return;
    var card = e.target.closest ? e.target.closest('.xp-card') : null;
    for (var i = 0; i < count; i++) if (data[i].card === card) { activate(i); return; }
  });

  // Sideways wheel and trackpad swipes turn the carousel; vertical scrolling is left alone.
  var wheelRest = 0;
  stage.addEventListener('wheel', function (e) {
    if (opened || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    target = null;
    vel = 0;
    pos += e.deltaX / (cardW + GAP * k);
    paint();
    clearTimeout(wheelRest);
    wheelRest = setTimeout(function () { settleTo(Math.round(pos)); }, 120);
  }, { passive: false });

  /** A side card comes to the middle; the middle card opens. */
  function activate(i) {
    if (i === current && Math.abs(fold(pos - i)) < 0.25) openRole(i);
    else goTo(i);
  }

  /* ---------- keyboard ---------- */

  document.addEventListener('keydown', function (e) {
    if (opened || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      // Only while the carousel is on screen, or focus is in it.
      var inside = carousel.contains(e.target);
      if (!inside && first.getBoundingClientRect().bottom < window.innerHeight * 0.5) return;
      e.preventDefault();
      nudge(e.key === 'ArrowRight' ? 1 : -1);
      return;
    }
    if (e.key === 'Home' || e.key === 'End') {
      if (!carousel.contains(e.target)) return;
      e.preventDefault();
      goTo(e.key === 'Home' ? 0 : count - 1);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      for (var i = 0; i < count; i++) {
        if (data[i].card === e.target) { e.preventDefault(); activate(i); return; }
      }
    }
  });

  /* ---------- the open role ---------- */

  var dialog = document.createElement('div');
  dialog.className = 'xp-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'xp-dialog-name');
  dialog.hidden = true;
  dialog.innerHTML =
    '<div class="xp-scrim"></div>' +
    '<div class="xp-sheet">' +
      '<div class="xp-panel">' +
        '<div class="xp-shot"><img alt=""></div>' +
        '<div class="xp-info"></div>' +
      '</div>' +
    '</div>' +
    '<button class="xp-close" type="button" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
  document.body.appendChild(dialog);
  var scrim = dialog.querySelector('.xp-scrim');
  var sheet = dialog.querySelector('.xp-sheet');
  var shot = dialog.querySelector('.xp-shot');
  var shotImg = shot.querySelector('img');
  var info = dialog.querySelector('.xp-info');
  var closeButton = dialog.querySelector('.xp-close');

  var behind = [].slice.call(document.querySelectorAll('body > *')).filter(function (el) {
    return el !== dialog && el.tagName !== 'SCRIPT';
  });

  var FLY = 620;
  var EASE = 'cubic-bezier(.2,.9,.25,1)';

  /** The move that puts the big picture over the card on screen, as a transform. */
  function fromCard(card) {
    var a = card.getBoundingClientRect();
    var b = shot.getBoundingClientRect();
    var s = Math.min(a.width / b.width, a.height / b.height);
    var x = a.left + (a.width - b.width * s) / 2 - b.left;
    var y = a.top + (a.height - b.height * s) / 2 - b.top;
    return 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px) scale(' + s.toFixed(4) + ')';
  }

  function openRole(i) {
    if (opened) return;
    land();
    var d = data[i];
    opened = { index: i, closing: false, anims: [] };

    shot.classList.toggle('is-nopic', !!d.nopic);
    if (d.img && !d.nopic) shotImg.src = d.img.currentSrc || d.img.src;
    info.innerHTML = '';
    [].forEach.call(d.text.children, function (child) { info.appendChild(child.cloneNode(true)); });
    var title = info.querySelector('.xp-name');
    if (title) title.id = 'xp-dialog-name';

    behind.forEach(function (el) { el.inert = true; });
    root.classList.add('xp-locked');
    dialog.hidden = false;
    sheet.scrollTop = 0;
    closeButton.focus({ preventScroll: true });

    if (calm || !shot.animate) {
      // Reduced motion: no flight, a short fade only (site.css turns CSS transitions off).
      if (dialog.animate) opened.anims = [dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })];
      return;
    }
    var start = fromCard(d.card);
    d.slide.style.visibility = 'hidden';
    dialog.classList.add('is-flying');
    var opts = function (duration, delay) { return { duration: duration, delay: delay || 0, easing: EASE, fill: 'backwards' }; };
    var fly = shot.animate([{ transform: start, borderRadius: '16px' }, { transform: 'none' }], opts(FLY));
    opened.anims = [
      fly,
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out', fill: 'backwards' }),
      info.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], opts(520, 200)),
      closeButton.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], opts(420, 260))
    ];
    fly.finished.then(function () { dialog.classList.remove('is-flying'); }, function () {});
  }

  function closeRole() {
    if (!opened || opened.closing) return;
    var o = opened;
    o.closing = true;
    var d = data[o.index];
    o.anims.forEach(function (a) { try { a.finish(); } catch (e) { /* already done */ } });

    function done() {
      dialog.hidden = true;
      dialog.classList.remove('is-flying');
      d.slide.style.visibility = '';
      d.shown = true;
      behind.forEach(function (el) { el.inert = false; });
      root.classList.remove('xp-locked');
      opened = null;
      d.card.focus({ preventScroll: true });
    }

    if (calm || !shot.animate) {
      if (!dialog.animate) { done(); return; }
      dialog.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' }).finished.then(function () {
        dialog.getAnimations().forEach(function (a) { a.cancel(); });
        done();
      }, done);
      return;
    }
    dialog.classList.add('is-flying');
    d.slide.style.visibility = '';
    var end = fromCard(d.card);
    d.slide.style.visibility = 'hidden';
    var opts = { duration: FLY * 0.8, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' };
    var back = shot.animate([{ transform: 'none' }, { transform: end, borderRadius: '16px' }], opts);
    scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FLY * 0.7, easing: 'ease-in', fill: 'forwards' });
    info.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px)' }], { duration: 180, fill: 'forwards' });
    closeButton.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    back.finished.then(function () {
      [shot, scrim, info, closeButton].forEach(function (el) {
        el.getAnimations().forEach(function (a) { a.cancel(); });
      });
      done();
    }, done);
  }

  closeButton.addEventListener('click', closeRole);
  dialog.addEventListener('click', function (e) {
    if (e.target === sheet || e.target === scrim || e.target === dialog) closeRole();
  });
  document.addEventListener('keydown', function (e) {
    if (!opened) return;
    if (e.key === 'Escape') { e.preventDefault(); closeRole(); return; }
    if (e.key !== 'Tab') return;
    // Tab is walked by hand: inert alone is not enough in Safari.
    var stops = [].slice.call(dialog.querySelectorAll('a[href], button')).filter(function (el) { return el.offsetParent !== null; });
    if (!stops.length) return;
    e.preventDefault();
    var at = stops.indexOf(document.activeElement);
    stops[at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
  });

  /* ---------- links from other pages: experience.html#author ---------- */

  function indexFromHash() {
    var id = decodeURIComponent(location.hash.slice(1));
    for (var i = 0; i < count; i++) if (data[i].id === id) return i;
    return -1;
  }
  window.addEventListener('hashchange', function () {
    var i = indexFromHash();
    if (i < 0 || opened) return;
    window.scrollTo(0, 0);
    goTo(i);
  });

  /* ---------- start ---------- */

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { measure(); lastPainted = null; paint(); }, 80);
  });

  var hashed = indexFromHash();
  var start = hashed >= 0 ? hashed : count - 1;
  if (hashed >= 0) {
    // The browser's own jump to the #role comes later, once the page has loaded: undo it too.
    window.scrollTo(0, 0);
    window.addEventListener('load', function () { if (window.scrollY < window.innerHeight) window.scrollTo(0, 0); });
  }

  // Straight to the final state, in this task: no transition may run on the first frame
  // (css: .xp-still), and the lamp gets no kick for the jump to the starting role.
  first.classList.add('is-live', 'xp-still');
  measure();
  pos = start;
  lastPainted = null;
  paint();
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      first.classList.remove('xp-still');
      // Under reduced motion site.css gives every property a .01ms transition, so the first
      // measure can still have read the pre-script padding. Measure again now it has gone.
      var w = cardW, h = cardH;
      measure();
      if (cardW !== w || cardH !== h) { lastPainted = null; paint(); }
    });
  });
})();
