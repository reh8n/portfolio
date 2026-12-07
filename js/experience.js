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
 * On load four agent cursors build the first screen (see build() at the end, js/agents.js).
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

  function measure() {
    var W = root.clientWidth;
    var H = stage.clientHeight || window.innerHeight * 0.6;
    // The middle card is drawn nearer than the rest (curve depth), so it shows about 18% larger,
    // and the helix lifts or drops it by up to a sixth of its height. 465 leaves room for both.
    k = Math.min(H / 465, (W * (W < 640 ? 0.64 : 0.34)) / BASE_W, 1.75);
    k = Math.max(k, 0.5);
    cardW = Math.round(BASE_W * k);
    cardH = Math.round(BASE_H * k);
    step = (cardW + GAP * k) * 0.72;
    stage.style.perspective = Math.round(PERSPECTIVE * k) + 'px';
    carousel.style.setProperty('--xp-w', cardW + 'px');
    carousel.style.setProperty('--xp-h', cardH + 'px');
    tickGap = Math.round(clamp(W * 0.13, 98, 190));
    time.style.setProperty('--xp-gap', tickGap + 'px');
  }

  /* ---------- paint ---------- */

  function paint() {
    for (var i = 0; i < count; i++) {
      var d = data[i];
      var distance = fold(i - pos);
      var ad = Math.abs(distance);
      var fade = clamp((FADE_TO - ad) / (FADE_TO - FADE_FROM), 0, 1);
      var show = fade > 0.001;
      if (show !== d.shown) { d.slide.style.visibility = show ? '' : 'hidden'; d.shown = show; }
      d.tickItem.style.transform = 'translateX(' + (distance * tickGap).toFixed(2) + 'px)';
      if (!show) continue;

      var phase = distance * Math.PI * 0.48;
      var wave = Math.sin(phase);
      var depthWave = Math.cos(phase);
      var strand = i % 2 === 0 ? 1 : -1;
      var x = distance * step;
      var y = wave * CURVE_HEIGHT * k * strand + strand * HELIX * k * Math.cos(phase * 0.5) * 0.5;
      var z = depthWave * CURVE_DEPTH * k;
      var active = easeOutCubic(clamp(1 - ad, 0, 1));
      var scale = INACTIVE_SCALE + (1 - INACTIVE_SCALE) * active;
      var opacity = (INACTIVE_OPACITY + (1 - INACTIVE_OPACITY) * active) * fade;
      var depthScale = 0.88 + clamp((z + CURVE_DEPTH * k) / (CURVE_DEPTH * k * 2), 0, 1) * 0.12;

      d.slide.style.transform =
        'translate(-50%,-50%) translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,' + z.toFixed(2) + 'px) ' +
        'rotateX(' + (wave * TILT * 0.35).toFixed(3) + 'deg) rotateY(' + (depthWave * ROTATION * strand).toFixed(3) + 'deg) ' +
        'rotateZ(' + (wave * TILT * strand).toFixed(3) + 'deg) scale(' + (scale * depthScale).toFixed(4) + ')';
      d.slide.style.opacity = opacity.toFixed(3);
      d.slide.style.zIndex = Math.round(100 - ad * 10 + depthWave * 4);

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
    if (show && show.playing) show.finish();
    window.scrollTo(0, 0);
    goTo(i);
  });

  /* ---------- start ---------- */

  var show = null;            // the agent-cursor build, while it runs
  var caret = null;           // its caret inside the middle card (removed when it ends)

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    if (show && show.playing) show.finish();     // the build measured the old size
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { measure(); lastPainted = null; paint(); }, 80);
  });

  var hashed = indexFromHash();
  var start = hashed >= 0 ? hashed : count - 1;
  first.classList.add('is-live');
  measure();
  if (hashed >= 0) {
    // The browser's own jump to the #role comes later, once the page has loaded: undo it too.
    window.scrollTo(0, 0);
    window.addEventListener('load', function () { if (window.scrollY < window.innerHeight) window.scrollTo(0, 0); });
  }

  /** Straight to the starting role, with no lamp kick for the jump. */
  function rest() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    target = null;
    vel = 0;
    pos = start;
    lastPainted = null;
    paint();
  }

  if (calm || !window.Agents) {
    rest();
    // Under reduced motion site.css gives every property a .01ms transition, so the first
    // measure can still read the page's pre-script padding. Measure again once it has gone.
    requestAnimationFrame(function () { requestAnimationFrame(function () { measure(); lastPainted = null; paint(); }); });
  } else {
    // Hidden (css: .xp-pre) until the build draws its first frame, in the same task.
    first.classList.add('xp-pre');
    rest();
    show = window.Agents.show({
      ignoreHash: true,           // a #role link is the carousel itself, in the first screen
      plan: build,
      onFinish: function () {
        first.classList.remove('xp-pre');
        if (caret && caret.parentNode) caret.parentNode.removeChild(caret);
        caret = null;
        show = null;
        rest();
      }
    });
  }

  /* ---------- the build ----------
   * Four cursors put the first screen together on load (js/agents.js runs the clock, the
   * cursors and the skip). Layout draws the date line left to right, then grabs a card on the
   * right and throws the helix in; the card rides the cursor and the helix glides on to the
   * starting role. Pricing pops the dates in and types the current one, Copy writes the middle
   * card's title (its caret sits inside the card, so it turns with it) and Polish sets the open
   * badge down. Any pointer, key, wheel or touch skips straight to the finished screen.
   */
  function build(s) {
    var E = window.Agents.ease;
    var vw = s.vw;
    var sd = data[start];

    // Measured first, in the finished state: the starting role in the middle.
    var sr = stage.getBoundingClientRect();
    var cx = sr.left + sr.width / 2, cy = sr.top + sr.height / 2;
    var tb = s.box(time);
    var dateEl = sd.tick.firstChild;
    var db = s.box(dateEl), dg = s.glyphs(dateEl);
    var badge = sd.card.querySelector('.xp-open-badge');
    var bb = s.box(badge);
    var nameEl = sd.text.querySelector('.xp-name');

    // The title is typed in the card's own (turned) plane: letters measured with the card
    // flat, the caret a node inside the card, and its spot on screen read back once turned.
    var keep = sd.slide.style.transform;
    sd.slide.style.transform = 'translate(-50%,-50%)';
    var ng = window.Agents.tighten(s.glyphs(nameEl), nameEl);
    sd.slide.style.transform = keep;
    caret = document.createElement('span');
    caret.className = 'xp-caret';
    caret.setAttribute('aria-hidden', 'true');
    sd.text.appendChild(caret);
    function caretAt(st) {
      caret.style.transform = 'translate(' + (nameEl.offsetLeft + st.x + 1).toFixed(1) + 'px,' + (nameEl.offsetTop + st.top).toFixed(1) + 'px)';
      caret.style.height = (st.bottom - st.top).toFixed(1) + 'px';
    }
    var nameStart = { x: 0, y: 0 };
    if (ng.steps.length) {
      caretAt(ng.steps[0]);
      var cr = caret.getBoundingClientRect();
      nameStart = { x: cr.left, y: cr.top + cr.height / 2 };
    }
    caret.style.opacity = '0';

    // Layout grabs the card before the starting one, right of the middle, drags the helix
    // left and lets go; it glides on and settles on the starting role.
    var P = Math.round(PERSPECTIVE * k);
    var D = Math.min(1.6, (vw * .4) / step);            // cards dragged
    var grabOffset = Math.min(1.4, (vw * .3) / step);   // where the grabbed card starts
    var gi = start - 1;
    var pos0 = gi - grabOffset;
    var R = start - pos0 - D;                           // cards still to glide after the throw
    var L0 = 260, L1 = 1060;                            // the date line is drawn
    var T0 = 1380, T1 = 1980;                           // the drag
    var tau = 300 * R / D;                              // the glide leaves at the speed of the drag
    function posAt(t) {
      if (t <= T0) return pos0;
      if (t <= T1) { var p = (t - T0) / (T1 - T0); return pos0 + D * p * p; }
      return start - R * Math.exp(-(t - T1) / tau);
    }
    /** The middle of card i on screen when the helix is at p (the same maths as paint). */
    function cardAt(i, p) {
      var distance = fold(i - p);
      var phase = distance * Math.PI * 0.48;
      var strand = i % 2 === 0 ? 1 : -1;
      var y = Math.sin(phase) * CURVE_HEIGHT * k * strand + strand * HELIX * k * Math.cos(phase * 0.5) * 0.5;
      var z = Math.cos(phase) * CURVE_DEPTH * k;
      var f = P / (P - z);
      return { x: cx + distance * step * f, y: cy + (y + cardH * .12) * f };
    }
    function onCard(t) { return cardAt(gi, posAt(t)); }
    function shift(t) { return fold(start - posAt(t)) * tickGap; }

    // Now to the first frame: the helix off to the left of where it lands.
    pos = pos0;
    lastPainted = null;
    paint();
    var dots = data.map(function (d) { return s.box(d.tick.lastChild); });
    first.classList.remove('xp-pre');

    var layout = s.agent('Layout');
    var copy = s.agent('Copy');
    var pricing = s.agent('Pricing');
    var polish = s.agent('Polish');

    // The date line, drawn left to right under Layout's cursor.
    var lineY = dots[start].y + dots[start].h / 2;
    var lx0 = tb.x + tb.w * .1, lx1 = tb.x + tb.w * .92;
    s.touch(time);
    s.touch(stage);
    s.track(function (t) {
      var at = t < L0 ? lx0 : t >= L1 ? tb.x + tb.w : s.where(layout, t).x;
      time.style.clipPath = t >= L1 ? 'none' : 'inset(0 ' + Math.max(0, tb.x + tb.w - at).toFixed(1) + 'px 0 0)';
      var p = E.prog(t, T0 - 420, 420);
      stage.style.opacity = p >= 1 ? '' : E.out(p).toFixed(3);
      var to = posAt(t);
      if (to !== pos) { pos = to; paint(); }
    });
    layout.at(0, s.offL, lineY + 70);
    layout.at(L0, lx0, lineY);
    layout.down(L0, L1);
    layout.at(L1, lx1, lineY, { drag: true });
    var g0 = onCard(T0);
    layout.at(T0 - 60, g0.x, g0.y, { bend: .1 });
    layout.down(T0, T1);
    layout.path(T0, T1, onCard);
    var rel = onCard(T1);
    layout.at(T1 + 280, rel.x - 46, rel.y + 34, { out: true });
    layout.hold(T1 + 420);
    layout.leave(T1 + 460, T1 + 1060, s.offL);

    // Pricing pops the dates in, left to right, hopping over the ones in view...
    var P0 = L0 + 620, hop = 430 / count;
    var order = data.map(function (d, i) { return i; }).sort(function (a, b) { return dots[a].x - dots[b].x; });
    var inView = order.filter(function (i) { return dots[i].x > tb.x + tb.w * .12 && dots[i].x + dots[i].w < tb.x + tb.w * .88; });
    pricing.at(0, s.offR, lineY + 90);
    order.forEach(function (i, n) {
      var tp = P0 + n * hop;
      s.pop(data[i].tick, tp, 380);
      if (inView.indexOf(i) >= 0) pricing.at(tp - 20, dots[i].x + dots[i].w / 2 + 2, dots[i].y + dots[i].h + 4, { bend: .05 });
    });
    // ...then types the current one, riding along as the date line slides under it.
    var D0 = T1 + 140;
    var dn = Math.max(dg.steps.length - 1, 1);
    var D1 = D0 + Math.min(Math.max(dn * 40, 220), 420);
    var ds = s.textStart(db, dg);
    pricing.at(D0 - 300, ds.x + shift(D0 - 300) - 4, ds.y + 8);
    pricing.down(D0 - 70, D0);
    pricing.path(D0 - 70, D1, function (t) {
      var st = dg.steps[Math.round(E.prog(t, D0, D1 - D0) * dn)] || dg.steps[0] || { x: 0, top: 0, bottom: db.h };
      return { x: db.x + st.x + shift(t) - 2, y: db.y + st.bottom + 2 };
    });
    s.type(dateEl, pricing, { box: db, glyphs: dg, t0: D0, t1: D1, shift: shift, tail: 360, move: false });
    pricing.hold(D1 + 200);
    pricing.leave(D1 + 260, D1 + 860, s.offR);

    // Copy writes the title once the helix has all but settled.
    var nn = ng.steps.length - 1;
    var C0 = T1 + Math.min(Math.max(tau * Math.log(R / .012), 420), 760);
    var C1 = C0 + Math.min(Math.max(nn * 26, 260), 520);
    if (nn >= 1) {
      s.touch(nameEl);
      copy.at(Math.max(0, C0 - 760), s.offL, nameStart.y + 40);
      copy.at(C0 - 70, nameStart.x - 4, nameStart.y + 6);
      copy.down(C0 - 70, C0);
      var W = ng.w + 30;
      s.track(function (t) {
        var p = E.prog(t, C0, C1 - C0);
        var st = ng.steps[Math.round(p * nn)];
        nameEl.style.clipPath = t < C0 ? 'inset(0 100% 100% 0)' : p >= 1 ? 'none' :
          'polygon(-30px -60px,' + W + 'px -60px,' + W + 'px ' + st.top + 'px,' + st.x + 'px ' + st.top + 'px,' +
          st.x + 'px ' + (st.bottom + 3) + 'px,-30px ' + (st.bottom + 3) + 'px)';
        var lit = t <= C1 || Math.floor((t - C1) / 240) % 2 === 1;
        var on = t >= C0 - 80 && t < C1 + 420 && lit;
        if (on) caretAt(st);
        caret.style.opacity = on ? '1' : '0';
      });
      s.until(C1 + 420);
      copy.hold(C1 + 140);
      copy.leave(C1 + 220, C1 + 820, s.offL);
    } else {
      copy.at(0, s.offL, cy).leave(0, 10, s.offL);
    }

    // Polish sets the open badge down on the middle card.
    var B0 = Math.max(C1 - 300, T1 + 600);
    var bx = bb.x + bb.w / 2, by = bb.y + bb.h / 2;
    polish.at(Math.max(0, B0 - 700), s.offR, by - 50);
    polish.at(B0 - 40, bx + 6, by + 8);
    polish.down(B0 - 40, B0 + 120);
    s.pop(badge, B0, 420);
    polish.hold(B0 + 500);
    polish.leave(B0 + 540, B0 + 1100, s.offR);
  }
})();
