/*
 * Projects page: a coverflow carousel, and a dialog that brings one project up close.
 *
 * Carousel: one fractional position `pos` is the only state that says where the cards are.
 * Every frame each card's offset from pos becomes a slide sideways, a push back in depth
 * and a turn away from the viewer, written straight to its style. With loop on, offsets are
 * folded the shorter way round the ring, so card 8 sits just left of card 1.
 *
 * Entrance: the agent cursors of js/agents.js build the first screen. Layout drags the cards
 * in and lets go, so they glide on and settle; Copy types the caption, Pricing its line;
 * Polish pops in the dots and sets the arrows down. pos is driven from the build's clock
 * while it runs, and any input finishes it on the first card at once.
 *
 * The theme lamp swings with the carousel: every paint tells window.__lamp how far the
 * cards just moved.
 *
 * Without this file the page is a plain list of the eight projects (see projects.css).
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var carousel = document.querySelector('.cf');
  var stage = carousel && carousel.querySelector('.cf-stage');
  var track = stage && stage.querySelector('.cf-track');
  if (!track) return;
  var slides = [].slice.call(track.querySelectorAll('.cf-slide'));
  var count = slides.length;
  if (!count) return;

  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The defaults of the original React component.
  var ROTATE = 44;            // degrees a neighbour turns away
  var DEPTH = 0.6;            // how far back a neighbour sits, in card widths
  var FALLOFF = 0.56;         // < 1 so the second and third neighbours do not run away
  var FADE = 0.1;             // opacity lost per card of distance
  var GAP = 0.05;             // space between cards, in card widths
  var LOOP = true;
  var RATIO = 1.6;            // the screenshots are 1280 x 800

  var pos = 0;                // which card is in the middle; 2.5 means halfway between 2 and 3
  var target = null;          // where pos is settling to, or null when still
  var cardW = 0, pitch = 0;
  var current = -1;           // the card nearest the middle, 0 .. count - 1
  var drag = null;
  var raf = 0;
  var opened = null;          // the open project, see openProject()
  var lastPos = null;         // pos at the last paint, for the lamp
  var quiet = false;          // a jump (skipping the build) is not a push
  var show = null;            // the build, while it runs

  function mod(n) { return ((n % count) + count) % count; }
  /** n folded to the shorter way round the ring: -count/2 .. count/2. */
  function fold(n) {
    if (!LOOP) return n;
    n = mod(n);
    return n > count / 2 ? n - count : n;
  }

  /* ---------- build ---------- */

  var data = slides.map(function (slide, i) {
    var card = slide.querySelector('.cf-card');
    var img = card.querySelector('img');
    var text = slide.querySelector('.cf-text');
    var name = text.querySelector('.cf-name').textContent;
    var tag = text.querySelector('.cf-tag');
    img.setAttribute('draggable', 'false');
    img.loading = 'eager';    // every card can be on screen, so none should wait for a scroll
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', 'slide');
    slide.setAttribute('aria-label', (i + 1) + ' of ' + count);
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '-1');
    // A small corner badge says the middle card opens.
    var badge = document.createElement('span');
    badge.className = 'cf-open-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>';
    card.appendChild(badge);
    return { slide: slide, card: card, img: img, text: text, name: name, tag: tag ? tag.textContent : '', id: slide.id, shown: true };
  });

  // Caption, dots and arrows only make sense once there is a carousel, so they are built here.
  var caption = document.createElement('div');
  caption.className = 'cf-caption';
  caption.setAttribute('aria-live', 'polite');
  caption.innerHTML = '<p class="cf-cap-name"></p><p class="cf-cap-line"></p>';
  var capName = caption.firstChild, capLine = caption.lastChild;

  var controls = document.createElement('div');
  controls.className = 'cf-controls';
  var prev = arrowButton('Previous project', 'M15 6l-6 6 6 6');
  var next = arrowButton('Next project', 'M9 6l6 6-6 6');
  var dotsBox = document.createElement('div');
  dotsBox.className = 'cf-dots';
  dotsBox.setAttribute('role', 'group');
  dotsBox.setAttribute('aria-label', 'Choose a project');
  var dots = data.map(function (d, i) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'cf-dot';
    b.setAttribute('aria-label', d.name);
    b.addEventListener('click', function () { goTo(i); });
    dotsBox.appendChild(b);
    return b;
  });
  controls.appendChild(prev);
  controls.appendChild(dotsBox);
  controls.appendChild(next);
  carousel.appendChild(caption);
  carousel.appendChild(controls);

  function arrowButton(label, path) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'cf-arrow';
    b.setAttribute('aria-label', label);
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>';
    return b;
  }
  prev.addEventListener('click', function () { nudge(-1); });
  next.addEventListener('click', function () { nudge(1); });

  /* ---------- size ---------- */

  function measure() {
    var W = document.documentElement.clientWidth;
    var H = window.innerHeight;
    var nav = document.querySelector('.nav');
    var top = nav ? nav.getBoundingClientRect().bottom + 12 : 80;
    // Room left for the card once the caption and buttons below it are paid for.
    var roomH = Math.max(H - top - 190, 160) / 1.45;
    var w = W < 640 ? W * 0.8 : W * 0.30 + 120;
    w = Math.min(w, 640, roomH * RATIO);
    cardW = Math.max(Math.round(w), 180);
    pitch = cardW * (1 + GAP);
    carousel.style.setProperty('--cf-w', cardW + 'px');
    carousel.style.setProperty('--cf-h', Math.round(cardW / RATIO) + 'px');
    track.style.perspective = (cardW * 3) + 'px';
  }

  /* ---------- paint ---------- */

  function paint() {
    // The lamp swings the way the cards move: positive when they moved right.
    if (lastPos !== null && window.__lamp && !quiet) {
      var moved = fold(lastPos - pos) * pitch;
      if (moved) window.__lamp.push(moved);
    }
    lastPos = pos;
    for (var i = 0; i < count; i++) {
      var d = data[i];
      var offset = fold(i - pos);
      var distance = Math.abs(offset);
      var ramp = Math.pow(distance, FALLOFF);
      var sign = offset < 0 ? -1 : offset > 0 ? 1 : 0;
      var tilt = Math.min(ROTATE * ramp, 82) * sign;
      // Fades out over the last half card before the far side, where a card jumps across the ring.
      var edge = LOOP ? Math.max(0, Math.min(1, count / 2 - distance)) : 1;
      var opacity = Math.max(0, 1 - FADE * distance) * edge;
      var show = opacity > 0.001;
      if (show !== d.shown) { d.slide.style.visibility = show ? '' : 'hidden'; d.shown = show; }
      if (!show) continue;
      d.slide.style.transform =
        'translate(-50%,-50%) translateX(' + (offset * pitch).toFixed(2) + 'px) ' +
        'translateZ(' + (-DEPTH * cardW * ramp).toFixed(2) + 'px) rotateY(' + (-tilt).toFixed(3) + 'deg)';
      d.slide.style.opacity = opacity.toFixed(3);
      d.slide.style.zIndex = 100 - Math.round(distance);
    }
    var now = mod(Math.round(pos));
    if (now !== current) setCurrent(now);
  }

  function setCurrent(i) {
    var hadFocus = current >= 0 && document.activeElement === data[current].card;
    current = i;
    data.forEach(function (d, j) {
      var on = j === i;
      d.card.setAttribute('tabindex', on ? '0' : '-1');
      d.card.setAttribute('aria-label', (on ? 'Open ' : 'Show ') + d.name);
      d.slide.classList.toggle('is-current', on);
      if (on) d.slide.removeAttribute('aria-hidden'); else d.slide.setAttribute('aria-hidden', 'true');
      if (on) dots[j].setAttribute('aria-current', 'true'); else dots[j].removeAttribute('aria-current');
    });
    capName.textContent = data[i].name;
    capLine.textContent = data[i].tag;
    // Arrow keys move focus along with the cards, so the next Enter opens what is in the middle.
    if (hadFocus) data[i].card.focus({ preventScroll: true });
  }

  /* ---------- motion ---------- */

  function tick() {
    raf = 0;
    if (target === null || drag) return;
    var remaining = target - pos;
    if (Math.abs(remaining) < 0.0004) {
      pos = target;
      target = null;
      // Keep pos small so it never loses precision after a lot of spinning.
      var wrapped = LOOP ? mod(pos) : pos;
      pos = wrapped;
      paint();
      return;
    }
    pos += remaining * 0.16;
    paint();
    raf = requestAnimationFrame(tick);
  }

  function settleTo(t) {
    if (!LOOP) t = Math.max(0, Math.min(count - 1, t));
    if (calm) { pos = t; target = null; paint(); return; }
    target = t;
    if (!raf) raf = requestAnimationFrame(tick);
  }

  /** Card i to the middle, the shorter way round. */
  function goTo(i) {
    var from = target === null ? pos : target;
    settleTo(from + fold(i - from));
  }

  function nudge(step) {
    var from = target === null ? Math.round(pos) : target;
    settleTo(from + step);
  }

  /** Stop wherever it is heading, at once (before the dialog measures a card). */
  function land() {
    if (target !== null) { pos = target; target = null; }
    pos = LOOP ? mod(Math.round(pos)) : Math.round(pos);
    paint();
  }

  /* ---------- drag ---------- */

  stage.addEventListener('pointerdown', function (e) {
    if (opened || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = {
      id: e.pointerId, startX: e.clientX, startY: e.clientY, startPos: pos,
      lastX: e.clientX, lastT: e.timeStamp, v: 0, moved: false
    };
  });

  stage.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.startX;
    if (!drag.moved) {
      if (Math.abs(dx) < 6) return;
      if (Math.abs(e.clientY - drag.startY) > Math.abs(dx)) { drag = null; return; }   // a vertical swipe
      drag.moved = true;
      drag.startX = e.clientX;          // no jump when the drag kicks in
      drag.startPos = target === null ? pos : pos;
      target = null;
      stage.classList.add('is-dragging');
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
      dx = 0;
    }
    pos = drag.startPos - dx / pitch;
    // Velocity in cards per second, smoothed so one jittery event does not decide the throw.
    var dt = Math.max(e.timeStamp - drag.lastT, 1);
    var v = -(e.clientX - drag.lastX) / pitch / (dt / 1000);
    drag.v = drag.v * 0.5 + v * 0.5;
    drag.lastX = e.clientX;
    drag.lastT = e.timeStamp;
    paint();
  });

  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    drag = null;
    stage.classList.remove('is-dragging');
    if (d.moved) {
      // A pointer that stopped before letting go throws nothing.
      var v = e.timeStamp - d.lastT > 100 ? 0 : d.v;
      var carry = Math.max(-2, Math.min(2, v * 0.18));
      settleTo(Math.round(pos + carry));
      justDragged = true;
      setTimeout(function () { justDragged = false; }, 0);
    }
  }
  var justDragged = false;
  // Opening happens on click, not pointerup: a touch also fires mouse events after the
  // pointerup, and those would land on the dialog and pull focus out of it.
  stage.addEventListener('click', function (e) {
    if (justDragged || opened) return;
    var card = e.target.closest ? e.target.closest('.cf-card') : null;
    var i = data.map(function (d) { return d.card; }).indexOf(card);
    if (i >= 0) activate(i);
  });
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  // Only the stage's own capture counts: a touch starts captured by the card under the finger,
  // and handing that capture to the stage fires lostpointercapture on the card, which bubbles.
  stage.addEventListener('lostpointercapture', function (e) { if (e.target === stage && drag && drag.moved) endDrag(e); });
  stage.addEventListener('dragstart', function (e) { e.preventDefault(); });

  // Sideways wheel and trackpad swipes turn the carousel; vertical scrolling is left alone.
  var wheelRest = 0;
  stage.addEventListener('wheel', function (e) {
    if (opened || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    target = null;
    pos += e.deltaX / pitch;
    paint();
    clearTimeout(wheelRest);
    wheelRest = setTimeout(function () { settleTo(Math.round(pos)); }, 120);
  }, { passive: false });

  /** A side card comes to the middle; the middle card opens. */
  function activate(i) {
    if (i === current) openProject(i);
    else goTo(i);
  }

  /* ---------- keyboard ---------- */

  // Listened for on the whole page, which is only the carousel, so the arrows work before
  // anything has focus. Form fields and modifier shortcuts are left alone.
  document.addEventListener('keydown', function (e) {
    if (opened || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      nudge(e.key === 'ArrowRight' ? 1 : -1);
      return;
    }
    var i = data.map(function (d) { return d.card; }).indexOf(e.target);
    if (i >= 0 && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      activate(i);
    }
  });

  /* ---------- the open project ---------- */

  var dialog = document.createElement('div');
  dialog.className = 'cf-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'cf-dialog-name');
  dialog.hidden = true;
  dialog.innerHTML =
    '<div class="cf-scrim"></div>' +
    '<div class="cf-sheet">' +
      '<div class="cf-panel">' +
        '<div class="cf-shot"><img alt=""></div>' +
        '<div class="cf-info"></div>' +
      '</div>' +
    '</div>' +
    '<button class="cf-close" type="button" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
  document.body.appendChild(dialog);
  var scrim = dialog.querySelector('.cf-scrim');
  var sheet = dialog.querySelector('.cf-sheet');
  var shot = dialog.querySelector('.cf-shot');
  var shotImg = shot.querySelector('img');
  var info = dialog.querySelector('.cf-info');
  var closeButton = dialog.querySelector('.cf-close');

  // Everything that must go quiet behind the dialog.
  var behind = [].slice.call(document.querySelectorAll('body > *')).filter(function (el) {
    return el !== dialog && el.tagName !== 'SCRIPT';
  });

  var FLY = 620;
  var EASE = 'cubic-bezier(.2,.9,.25,1)';

  /** The move that puts the big picture exactly over the card, as a transform. */
  function fromCard(card) {
    var a = card.getBoundingClientRect();
    var b = shot.getBoundingClientRect();
    var s = a.width / b.width;
    return 'translate(' + (a.left - b.left).toFixed(2) + 'px,' + (a.top - b.top).toFixed(2) + 'px) scale(' + s.toFixed(4) + ')';
  }

  function openProject(i) {
    if (opened) return;
    land();
    var d = data[i];
    opened = { index: i, closing: false, anims: [] };

    shotImg.src = d.img.currentSrc || d.img.src;
    shotImg.alt = d.img.alt;
    info.innerHTML = '';
    [].forEach.call(d.text.children, function (child) { info.appendChild(child.cloneNode(true)); });
    var title = info.querySelector('.cf-name');
    if (title) title.id = 'cf-dialog-name';

    behind.forEach(function (el) { el.inert = true; });
    root.classList.add('cf-locked');
    dialog.hidden = false;
    sheet.scrollTop = 0;
    closeButton.focus({ preventScroll: true });

    if (calm || !shot.animate) {
      // Reduced motion: no flight, only a short fade (a script animation, since site.css
      // switches CSS transitions off for reduced motion).
      d.card.style.visibility = 'hidden';
      if (dialog.animate) opened.anims = [dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })];
      return;
    }
    var start = fromCard(d.card);
    d.card.style.visibility = 'hidden';
    dialog.classList.add('is-flying');
    var opts = function (duration, delay) { return { duration: duration, delay: delay || 0, easing: EASE, fill: 'backwards' }; };
    var fly = shot.animate([
      { transform: start, borderRadius: '14px', boxShadow: '0 0 0 rgba(0,0,0,0)' },
      { transform: 'none' }
    ], opts(FLY));
    opened.anims = [
      fly,
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out', fill: 'backwards' }),
      info.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], opts(520, 220)),
      closeButton.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], opts(420, 260))
    ];
    fly.finished.then(function () { dialog.classList.remove('is-flying'); }, function () {});
  }

  function closeProject() {
    if (!opened || opened.closing) return;
    var o = opened;
    o.closing = true;
    var d = data[o.index];
    o.anims.forEach(function (a) { try { a.finish(); } catch (e) { /* already done */ } });

    function done() {
      dialog.hidden = true;
      dialog.classList.remove('is-flying');
      d.card.style.visibility = '';
      behind.forEach(function (el) { el.inert = false; });
      root.classList.remove('cf-locked');
      opened = null;
      d.card.focus({ preventScroll: true });
      if (pendingHash !== null) { var h = pendingHash; pendingHash = null; goTo(h); }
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
    var end = fromCard(d.card);
    var opts = { duration: FLY * 0.8, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' };
    var back = shot.animate([{ transform: 'none' }, { transform: end, borderRadius: '14px' }], opts);
    scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FLY * 0.7, easing: 'ease-in', fill: 'forwards' });
    info.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px)' }], { duration: 180, fill: 'forwards' });
    closeButton.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    back.finished.then(function () {
      // Drop the leftover fills so the next open starts clean.
      [shot, scrim, info, closeButton].forEach(function (el) {
        el.getAnimations().forEach(function (a) { a.cancel(); });
      });
      done();
    }, done);
  }

  closeButton.addEventListener('click', closeProject);
  // A click on the blurred background, not on the project itself, closes it.
  dialog.addEventListener('click', function (e) {
    if (e.target === sheet || e.target === scrim || e.target === dialog) closeProject();
  });
  document.addEventListener('keydown', function (e) {
    if (!opened) return;
    if (e.key === 'Escape') { e.preventDefault(); closeProject(); return; }
    if (e.key !== 'Tab') return;
    // Tab is walked by hand: inert alone is not enough in Safari, which skips links when
    // tabbing by default and would drop focus onto the page behind.
    var stops = [].slice.call(dialog.querySelectorAll('a[href], button')).filter(function (el) { return el.offsetParent !== null; });
    if (!stops.length) return;
    e.preventDefault();
    var at = stops.indexOf(document.activeElement);
    var to = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
    stops[to].focus();
  });

  /* ---------- links from other pages: projects.html#lively ---------- */

  function indexFromHash() {
    var id = decodeURIComponent(location.hash.slice(1));
    for (var i = 0; i < count; i++) if (data[i].id === id) return i;
    return -1;
  }
  var pendingHash = null;
  window.addEventListener('hashchange', function () {
    var i = indexFromHash();
    if (i < 0) return;
    if (opened) { pendingHash = i; closeProject(); } else goTo(i);
  });

  /* ---------- start ---------- */

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    if (show && show.playing) show.finish();     // the build measured the old size
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { measure(); paint(); }, 80);
  });

  measure();
  var first = Math.max(indexFromHash(), 0);
  carousel.classList.add('is-live');
  // An anchor jump would try to bring the slide into view; the page itself never scrolls.
  window.scrollTo(0, 0);

  function sweep() {
    // The cards sweep in from the right and settle on the first one.
    pos = first - 2.6;
    paint();
    stage.animate && stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
    settleTo(first);
  }

  if (calm) {
    pos = first;
    paint();
  } else if (!window.Agents) {
    sweep();
  } else {
    // Hidden (css: .cf-pre) until the build draws its first frame, in the same task.
    carousel.classList.add('cf-pre');
    quiet = true;
    pos = first;
    paint();
    quiet = false;
    show = window.Agents.show({
      ignoreHash: true,           // a #project link is the carousel itself, in the first screen
      plan: build,
      onFinish: function (how) {
        carousel.classList.remove('cf-pre');
        if (how === 'off') { show = null; sweep(); return; }
        // Land on the first card at once (a skip is a jump, not a push).
        target = null;
        quiet = true;
        pos = first;
        paint();
        quiet = false;
        show = null;
      }
    });
  }

  /* ---------- the build ---------- */

  function build(s) {
    var E = window.Agents.ease;
    var vw = s.vw;
    var sr = stage.getBoundingClientRect();
    var cx = sr.left + sr.width / 2, cy = sr.top + sr.height / 2;
    var cardH = cardW / RATIO;
    var persp = cardW * 3;

    // Measured while the page is in its finished state: first card in the middle.
    var capName = caption.firstChild, capLine = caption.lastChild;
    var nb = s.box(capName), ng = window.Agents.tighten(s.glyphs(capName), capName);
    var lb = s.box(capLine), lg = s.glyphs(capLine);
    var dotBoxes = dots.map(function (d) { return s.box(d); });
    var pb = s.box(prev), xb = s.box(next);

    /** Where a card's middle shows on screen when it sits `offset` cards from the centre. */
    function screenX(offset) {
      var ramp = Math.pow(Math.abs(offset), FALLOFF);
      return cx + offset * pitch * persp / (persp + DEPTH * cardW * ramp);
    }

    // Layout grabs a card on the right, drags the row in, and lets go; the row glides on.
    var shrink = persp / (persp + DEPTH * cardW);
    var dragPx = Math.min(vw * .4, pitch * shrink * 1.1);
    var D = dragPx / (pitch * shrink);         // cards dragged
    var R = 1.2;                               // cards still to glide after the throw
    var pos0 = first - D - R;
    var T0 = 560, T1 = 1160;
    var tau = 300 * R / D;                     // the glide leaves at the speed of the drag
    function posAt(t) {
      if (t <= T0) return pos0;
      if (t <= T1) { var p = (t - T0) / (T1 - T0); return pos0 + D * p * p; }
      return first - R * Math.exp(-(t - T1) / tau);
    }
    var grabOffset = Math.min(.9, (vw * .3) / (pitch * shrink));
    var gi = Math.round(pos0 + grabOffset);    // the card under the cursor
    var gy = cy + cardH * .12;
    function onCard(t) { return { x: screenX(gi - posAt(t)), y: gy }; }

    pos = pos0;
    paint();
    carousel.classList.remove('cf-pre');

    s.touch(stage);
    s.track(function (t) {
      var p = E.prog(t, 0, 420);
      stage.style.opacity = p >= 1 ? '' : E.out(p).toFixed(3);
      var to = posAt(t);
      if (to !== pos) { pos = to; paint(); }
    });

    var layout = s.agent('Layout');
    var copy = s.agent('Copy');
    var pricing = s.agent('Pricing');
    var polish = s.agent('Polish');

    var g0 = onCard(T0);
    layout.at(0, s.offR, cy - cardH * .3);
    layout.at(T0, g0.x, g0.y);
    layout.down(T0, T1);
    layout.path(T0, T1, onCard);
    // After letting go the hand drifts on a little, then measures the card that landed.
    var rel = onCard(T1);
    layout.at(T1 + 260, rel.x - 50, rel.y + 30, { out: true });
    var settleAt = T1 + tau * Math.log(R / .02);
    var card = { x: cx - cardW / 2, y: cy - cardH / 2, w: cardW, h: cardH };
    var m0 = Math.max(settleAt - 250, T1 + 700);
    s.marquee(null, layout, { box: card, from: { x: card.x, y: card.y }, to: { x: card.x + card.w, y: card.y + card.h }, t0: m0, t1: m0 + 520, keep: 360 });
    layout.hold(m0 + 640);
    layout.leave(m0 + 700, m0 + 1300, s.offR);

    // Copy types the caption once the row has slowed onto the first card.
    var named = T1 + tau * Math.log(R / .45);
    var n0 = Math.max(named + 60, 1500);
    var typed = Math.min(Math.max(ng.steps.length * 34, 260), 620);
    copy.at(Math.max(0, n0 - 700), s.offL, nb.y + nb.h / 2);
    s.type(capName, copy, { box: nb, glyphs: ng, t0: n0, t1: n0 + typed, outline: true, tail: 380 });
    copy.hold(n0 + typed + 120);
    copy.leave(n0 + typed + 200, n0 + typed + 800, s.offL);

    // Pricing streams in the line under it.
    var l0 = n0 + typed - 60;
    pricing.at(Math.max(0, l0 - 760), s.offR, lb.y + 40);
    s.type(capLine, pricing, { box: lb, glyphs: lg, t0: l0, t1: l0 + Math.min(Math.max(lg.steps.length * 16, 200), 420), tail: 200 });
    pricing.hold(l0 + 520);
    pricing.leave(l0 + 600, l0 + 1200, s.offR);

    // Polish pops the dots in, one by one, then sets the two arrows down.
    var d0 = 900;
    polish.at(0, s.offR, dotBoxes[0].y - 60);
    polish.at(d0 - 80, dotBoxes[0].x + dotBoxes[0].w / 2, dotBoxes[0].y + dotBoxes[0].h * .7);
    dots.forEach(function (d, i) {
      var b = dotBoxes[i];
      polish.at(d0 + i * 70, b.x + b.w / 2, b.y + b.h * .7, { bend: .06 });
      s.pop(d, d0 + i * 70 + 20, 380);
    });
    var a0 = d0 + dots.length * 70 + 220;
    s.place(prev, polish, { box: pb, t0: a0, t1: a0 + 400, keep: 360 });
    s.place(next, polish, { box: xb, t0: a0 + 560, t1: a0 + 960, keep: 360 });
    polish.hold(a0 + 1100);
    polish.leave(a0 + 1180, a0 + 1780, s.offR);
  }
})();
