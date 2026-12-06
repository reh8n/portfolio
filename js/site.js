/* Shared behaviour for every page: the theme lamp, rise-in on scroll, the contact form. */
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

  // Follow a change made in another tab.
  window.addEventListener('storage', function (e) {
    if (e.key === 'theme' && (e.newValue === 'dark' || e.newValue === 'light')) paintTheme(e.newValue);
  });

  /* ---------- rise in on scroll ---------- */

  var rises = [].slice.call(document.querySelectorAll('.rise'));
  if (rises.length) {
    if (calm || !('IntersectionObserver' in window)) {
      rises.forEach(function (el) { el.classList.add('in'); });
    } else {
      var seen = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('in');
          seen.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
      rises.forEach(function (el) { seen.observe(el); });
    }
  }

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
