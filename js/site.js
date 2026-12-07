/* Shared behaviour for every page: the theme lamp, page changes, the contact form. */
(function () {
  'use strict';
  window.__site = true;       // tells the failsafe in the page head that this file arrived

  var root = document.documentElement;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- theme ---------- */

  var lamp = document.querySelector('.lamp');
  var lampButton = document.querySelector('.lamp-button');
  var themeMeta = document.querySelector('meta[name="theme-color"]');

  function currentTheme() { return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }

  function paintTheme(theme) {
    root.setAttribute('data-theme', theme);
    if (themeMeta) themeMeta.setAttribute('content', theme === 'dark' ? '#0b0c0e' : '#ffffff');
    if (lampButton) {
      lampButton.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    }
  }
  paintTheme(currentTheme());

  function setTheme(theme) {
    try { localStorage.setItem('theme', theme); } catch (e) { /* private mode: the choice lasts for this page only */ }
    if (calm || !document.startViewTransition || !lampButton) { paintTheme(theme); return; }
    // The new theme grows out of the lamp as a circle.
    var box = lampButton.getBoundingClientRect();
    var x = box.left + box.width / 2, y = box.top + box.height / 2;
    var far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.style.setProperty('--wipe-x', x + 'px');
    root.style.setProperty('--wipe-y', y + 'px');
    root.style.setProperty('--wipe-r', Math.ceil(far) + 'px');
    root.classList.add('theme-wipe');
    var done = function () { root.classList.remove('theme-wipe'); };
    try {
      document.startViewTransition(function () { paintTheme(theme); }).finished.then(done, done);
    } catch (e) { paintTheme(theme); done(); }
  }

  /* ---------- lamp: a bulb on a string ----------
   * The cord is a chain of points (Verlet integration: each point keeps going the way it was
   * going, gravity pulls it down, then the links are pulled back to length). The bulb is the
   * heavy last point. The pointer bats the string as it passes through it, the bulb can be
   * grabbed and thrown, a click tugs it, and a carousel calls window.__lamp.push(px) each frame
   * with how far it just moved (positive when its pictures moved right).
   * Without this script, or with reduced motion, the plain cord in the page is used instead.
   */
  var rope = null;
  var dragMoved = false;

  if (lamp && lampButton && !calm && window.requestAnimationFrame) (function () {
    var cord = lamp.querySelector('.lamp-cord');
    if (!cord) return;
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    var path = document.createElementNS(NS, 'path');
    svg.setAttribute('class', 'lamp-rope');
    svg.setAttribute('aria-hidden', 'true');
    svg.appendChild(path);
    lamp.insertBefore(svg, lamp.firstChild);
    lamp.classList.add('is-rope');

    var N = 9, GRAVITY = 3200, DRAG = 0.986, STEP = 1 / 120;
    var len = 0, seg = 0, pts = [], extra = 0;
    var running = false, last = 0, carry = 0, still = 0;
    var held = null;                  // while the bulb is held: where it is being held, in rope space

    function measure() {
      len = cord.offsetHeight;        // from where the cord starts to the top of the bulb
      seg = len / N;
      svg.style.top = cord.offsetTop + 'px';
      pts = [];
      for (var i = 0; i <= N; i++) pts.push({ x: 0, y: i * seg, px: 0, py: i * seg });
      draw();
    }
    // Where the cord starts, on screen.
    function origin() {
      var box = svg.getBoundingClientRect();
      return { x: box.left, y: box.top };
    }

    function simulate() {
      var i, k, p, vx, vy;
      for (i = 1; i <= N; i++) {
        p = pts[i];
        vx = (p.x - p.px) * DRAG; vy = (p.y - p.py) * DRAG;
        p.px = p.x; p.py = p.y;
        p.x += vx; p.y += vy + GRAVITY * STEP * STEP;
      }
      for (k = 0; k < 14; k++) {
        if (held) { pts[N].x = held.x; pts[N].y = held.y; }
        for (i = 1; i <= N; i++) {
          var a = pts[i - 1], b = pts[i];
          var dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
          var want = seg + (i === N ? extra : 0);
          var off = (d - want) / d;
          // The top is fixed, the bulb weighs five links, a held bulb does not give.
          var wa = i === 1 ? 0 : 1, wb = i === N ? (held ? 0 : 0.2) : 1;
          var sum = wa + wb; if (!sum) continue;
          a.x += dx * off * wa / sum; a.y += dy * off * wa / sum;
          b.x -= dx * off * wb / sum; b.y -= dy * off * wb / sum;
        }
      }
      extra *= 0.94;
    }

    function draw() {
      var d = 'M0 0', i;
      for (i = 1; i < N; i++) {
        var mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
        d += ' Q' + pts[i].x.toFixed(2) + ' ' + pts[i].y.toFixed(2) + ' ' + mx.toFixed(2) + ' ' + my.toFixed(2);
      }
      d += ' L' + pts[N].x.toFixed(2) + ' ' + pts[N].y.toFixed(2);
      path.setAttribute('d', d);
      var e = pts[N], f = pts[N - 1];
      var turn = Math.atan2(-(e.x - f.x), e.y - f.y) * 180 / Math.PI;
      lampButton.style.transform = 'translate(' + e.x.toFixed(2) + 'px,' + (e.y - len).toFixed(2) + 'px) rotate(' + turn.toFixed(2) + 'deg)';
    }

    function frame(now) {
      carry += Math.min((now - last) / 1000 || 0, 0.05);
      last = now;
      while (carry >= STEP) { simulate(); carry -= STEP; }
      draw();
      var e = pts[N], moving = Math.abs(e.x - e.px) + Math.abs(e.y - e.py) + Math.abs(e.x) + Math.abs(extra);
      still = moving < 0.03 && !held ? still + 1 : 0;
      if (still > 40) { running = false; measure(); return; }
      requestAnimationFrame(frame);
    }
    function wake() {
      still = 0;
      if (running) return;
      running = true; last = performance.now(); carry = 0;
      requestAnimationFrame(frame);
    }

    // Give point i a shove of (vx, vy) pixels a second.
    function shove(i, vx, vy) { pts[i].px -= vx * STEP; pts[i].py -= vy * STEP; }

    measure();
    window.addEventListener('resize', function () { if (!held) measure(); });

    // The pointer bats whatever part of the string it passes through.
    var was = null;
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' || held) { was = null; return; }
      var o = origin(), x = e.clientX - o.x, y = e.clientY - o.y;
      if (was && Math.abs(x) < 140 && y < len + 140) {
        var mx = Math.max(-40, Math.min(40, x - was.x)), my = Math.max(-40, Math.min(40, y - was.y));
        var hit = false;
        for (var i = 1; i <= N; i++) {
          var bulb = i === N;
          var cx = pts[i].x, cy = pts[i].y + (bulb ? lampButton.offsetHeight / 2 : 0);
          var reach = bulb ? lampButton.offsetWidth / 2 + 6 : 16;
          var d = Math.hypot(x - cx, y - cy);
          if (d > reach) continue;
          var force = (1 - d / reach) * (bulb ? 14 : 40);
          shove(i, mx * force, my * force * 0.4);
          hit = true;
        }
        if (hit) wake();
      }
      was = { x: x, y: y };
    }, { passive: true });

    // Grab the bulb and throw it. A press that does not move is still a click.
    var grab = null;
    lampButton.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      var o = origin();
      grab = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: pts[N].x - (e.clientX - o.x), dy: pts[N].y - (e.clientY - o.y) };
      dragMoved = false;
      try { lampButton.setPointerCapture(e.pointerId); } catch (err) {}
    });
    lampButton.addEventListener('pointermove', function (e) {
      if (!grab || e.pointerId !== grab.id) return;
      if (!dragMoved && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 6) return;
      dragMoved = true;
      lamp.classList.add('is-held');
      var o = origin(), x = e.clientX - o.x + grab.dx, y = e.clientY - o.y + grab.dy;
      var far = Math.hypot(x, y), most = len + 26;        // the string only stretches so far
      if (far > most) { x *= most / far; y *= most / far; }
      held = { x: x, y: y };
      wake();
    });
    function letGo(e) {
      if (!grab || (e && e.pointerId !== grab.id)) return;
      grab = null; held = null;
      lamp.classList.remove('is-held');
      wake();
    }
    lampButton.addEventListener('pointerup', letGo);
    lampButton.addEventListener('pointercancel', letGo);

    rope = {
      tug: function () { extra = 13; shove(N, 0, 240); wake(); },
      push: function (px) {
        // A nudge, not a gale: a long drag swings the bulb a few pixels, and no further once it is moving.
        var speed = (pts[N].x - pts[N].px) / STEP;
        var v = Math.max(-30, Math.min(30, px)) * 0.16;
        if (Math.abs(speed + v) > 70) return;
        for (var i = 1; i <= N; i++) shove(i, v * i / N, 0);
        wake();
      }
    };
  })();

  if (lampButton) {
    lampButton.addEventListener('click', function (e) {
      if (dragMoved) { dragMoved = false; e.preventDefault(); return; }   // that was a throw, not a click
      if (rope) rope.tug();
      setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
    });
  }

  window.__lamp = {
    push: function (px) { if (rope && px && isFinite(px)) rope.push(px); }
  };

  // Follow a change made in another tab.
  window.addEventListener('storage', function (e) {
    if (e.key === 'theme' && (e.newValue === 'dark' || e.newValue === 'light')) paintTheme(e.newValue);
  });

  /* ---------- page changes ---------- */

  // A link to another page of the site: the content slides out toward the side the next page is
  // not on, then the link is followed. The page head of the next page reads pg-from and brings
  // its content in from the other side. The nav and lamp are left alone.
  var ORDER = ['home', 'projects', 'services', 'me', 'experience', 'lab', 'contact'];
  var here = (document.body.className.match(/\bpage-([\w-]+)/) || [])[1] || '';
  var leaving = false;

  function pageOf(url) {
    var file = url.pathname.split('/').pop().replace(/\.html$/, '');
    if (file === '' || file === 'index') return 'home';
    if (file === 'lively' || file === 'prospector') return 'projects';
    if (file === 'card') return 'card';
    return file;
  }

  document.addEventListener('click', function (e) {
    if (leaving || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target.closest && e.target.closest('a[href]');
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
    var url;
    try { url = new URL(link.href, location.href); } catch (err) { return; }
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
    if (url.pathname === location.pathname && url.search === location.search) return;   // a jump within this page
    if (!/(\/|\.html)$/.test(url.pathname)) return;                                     // a file, not a page
    try { sessionStorage.setItem('pg-from', here); } catch (err) {}
    if (calm) return;
    e.preventDefault();
    leaving = true;
    var a = ORDER.indexOf(here), b = ORDER.indexOf(pageOf(url));
    root.style.setProperty('--leave-x', a >= 0 && b >= 0 && b < a ? '44px' : '-44px');
    // To or from Experience the nav changes ends of the screen: it leaves the way it is going.
    var toXp = pageOf(url) === 'experience', fromXp = here === 'experience', wait = 150;
    if (toXp !== fromXp) { root.classList.add(fromXp ? 'nav-drops' : 'nav-lifts'); wait = 260; }
    root.classList.add('is-leaving');
    setTimeout(function () { location.href = url.href; }, wait);
  });
  // Back from the page cache: the content was left slid out.
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    leaving = false;
    root.classList.remove('is-leaving', 'nav-drops', 'nav-lifts');
    root.removeAttribute('data-enter');
  });

  /* ---------- contact form (Netlify Forms) ---------- */

  var form = document.querySelector('form[data-netlify]');
  if (form && !form.hasAttribute('data-letter') && window.fetch && window.URLSearchParams) {   // the contact page's letter (js/contact.js) sends itself
    var note = form.querySelector('.form-note');
    var send = form.querySelector('button[type="submit"]');
    var sent = document.querySelector('.sent');
    var asking = note ? note.textContent : '';

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (send.disabled) return;
      send.disabled = true;
      note.classList.remove('is-bad');
      note.textContent = 'Sending.';
      fetch(form.getAttribute('action') || '/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(new FormData(form)).toString()
      }).then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        form.hidden = true;
        sent.hidden = false;
        sent.focus();
      }).catch(function () {
        send.disabled = false;
        note.classList.add('is-bad');
        note.textContent = 'That did not send. Try again, or email me directly using the link on this page.';
      });
    });
    form.addEventListener('input', function () {
      if (!note.classList.contains('is-bad')) return;
      note.classList.remove('is-bad');
      note.textContent = asking;
    });
  }
})();
