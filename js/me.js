/*
 * Me page.
 *
 * 1. Entrance: a copy of the nav's "Rehan Ali" lifts out of the nav, flies to the middle of the
 *    screen growing toward you, then dissolves in a blur while the hero behind it sharpens.
 *    The nav keeps its own name the whole time. Any key, click, wheel or touch skips to the end.
 * 2. Scroll: the hero's frame sticks while the portrait sinks away and the rows of type slide
 *    apart, then the About section rises over it. Transforms and opacity only.
 * 3. Life: the portrait leans a little toward the pointer; the About pictures drift with scroll.
 *
 * The held state (blurred, dim, a little large) is css/me.css's, from the first paint, with all of
 * the hero already in it, and the nav pill held blurred and dim beside it. This script only animates out of it and then adds .me-settled, which
 * drops the hold. It never writes the hold itself, so the hero cannot paint sharp and then blur.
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

  var HOLD = { filter: 'blur(22px)', opacity: 0.5, transform: 'scale(1.04)' };   // as in css/me.css
  var NAV_HOLD = { filter: 'blur(22px)', opacity: 0.5 };
  var nav = document.querySelector('.nav');

  // Play the entrance only at the top of the page, with motion allowed, and only if the CSS
  // failsafe (it un-blurs the hero by itself from 3s) has not begun.
  var now = document.timeline && document.timeline.currentTime != null ? document.timeline.currentTime : 0;
  var entering = !calm && !!stick.animate && window.scrollY < 40 && now < 2600;
  function settle() { body.classList.add('me-settled'); body.classList.remove('me-entering'); }
  if (entering) body.classList.add('me-entering'); else settle();
  body.classList.add('me-live');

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
    // At the top everything is as written (no inline styles).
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
    if (p !== lastP) { paintHero(p); lastP = p; }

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

  var focus = null, navFocus = null;
  function bail() {
    if (focus) focus.cancel();
    if (navFocus) navFocus.cancel();
    settle();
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
      // The name dissolves as the hero comes into focus behind it. Until now the hold was the
      // CSS rule's; the animation starts from the same values and ends held sharp (fill), so
      // .me-settled can drop the rule and the animation go in the same frame.
      focus = stick.animate([HOLD, { filter: 'blur(0px)', opacity: 1, transform: 'none' }],
        { duration: 1100, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'forwards' });
      // The nav comes into focus with it, on the same curve. The animation only overrides the CSS
      // hold while it runs and is cancelled at the end, so no filter stays on the nav.
      var held = [focus];
      if (nav) {
        navFocus = nav.animate([NAV_HOLD, { filter: 'blur(0px)', opacity: 1 }],
          { duration: 1100, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'forwards' });
        held.push(navFocus);
      }
      held.forEach(function (a) {
        if (skipped) a.finish(); else wakers.push(function () { a.finish(); });
      });
      var sharp = Promise.all(held.map(function (a) { return a.finished.catch(function () {}); }));
      var gone = play(word, [
        { filter: 'blur(0px)', opacity: 1, transform: 'scale(1)' },
        { filter: 'blur(18px)', opacity: 0, transform: 'scale(1.16)' }
      ], { duration: 900, easing: 'cubic-bezier(.4,0,.7,.4)', fill: 'forwards' });
      return Promise.all([sharp, gone]);
    });
  }).then(function () {
    wakers.length = 0;   // a late click or key has nothing left to skip
    settle();
    if (focus) focus.cancel();
    if (navFocus) navFocus.cancel();
    focus = navFocus = null;
    if (fly) fly.remove();
    fly = null;
  }).catch(bail);
})();
