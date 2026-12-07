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

  if (lampButton) {
    lampButton.addEventListener('click', function () {
      if (lamp && !calm) {
        lamp.classList.remove('is-pulled');
        void lamp.offsetWidth;            // restart the tug
        lamp.classList.add('is-pulled');
      }
      setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
    });
  }

  /* ---------- lamp swing ----------
   * A carousel calls window.__lamp.push(px) each frame with how far it just moved:
   * positive when its pictures moved right, negative when they moved left.
   * The lamp is a damped pendulum that gets kicked that way and settles.
   */
  var swing = { angle: 0, speed: 0, running: false, last: 0 };
  function swingStep(now) {
    var dt = Math.min((now - swing.last) / 1000 || 0.016, 0.05);
    swing.last = now;
    swing.speed += (-70 * swing.angle - 5.5 * swing.speed) * dt;   // spring back, with drag
    swing.angle += swing.speed * dt;
    if (swing.angle > 24) { swing.angle = 24; swing.speed = Math.min(swing.speed, 0); }
    if (swing.angle < -24) { swing.angle = -24; swing.speed = Math.max(swing.speed, 0); }
    if (Math.abs(swing.angle) < 0.02 && Math.abs(swing.speed) < 0.2) {
      swing.angle = 0; swing.speed = 0; swing.running = false;
      lamp.style.rotate = '';
      return;
    }
    // CSS turns clockwise for positive angles, which carries the lamp's end to the left.
    lamp.style.rotate = (-swing.angle).toFixed(2) + 'deg';
    requestAnimationFrame(swingStep);
  }
  window.__lamp = {
    push: function (px) {
      if (!lamp || calm || !px || !isFinite(px)) return;
      swing.speed += Math.max(-40, Math.min(40, px)) * 0.7;
      if (!swing.running) { swing.running = true; swing.last = performance.now(); requestAnimationFrame(swingStep); }
    }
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
    root.classList.add('is-leaving');
    setTimeout(function () { location.href = url.href; }, 150);
  });
  // Back from the page cache: the content was left slid out.
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    leaving = false;
    root.classList.remove('is-leaving');
    root.removeAttribute('data-enter');
  });

  /* ---------- contact form (Netlify Forms) ---------- */

  var form = document.querySelector('form[data-netlify]');
  if (form && window.fetch && window.URLSearchParams) {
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
