/* Contact: the letter. Writes today's date, signs with the name as it is typed, lets the message
   lines grow, sends the form to Netlify, and on success folds the letter into an envelope that
   gets its stamp and flies off. Without this file the form is an ordinary POST. */
(function () {
  'use strict';

  var form = document.querySelector('form[data-letter]');
  if (!form) return;

  var desk = form.closest('.lt-desk') || document.body;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nameIn = form.querySelector('[name="name"]');
  var message = form.querySelector('textarea[name="message"]');
  var sig = form.querySelector('[data-lt-sig]');
  var note = form.querySelector('.lt-note');
  var send = form.querySelector('button[type="submit"]');
  var sent = document.querySelector('.lt-sent');
  var stamp = document.querySelector('.lt-stamp');
  var asking = note ? note.textContent : '';

  /* ---------- the date, in plain English ---------- */

  var today = new Date();
  var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var longDate = today.getDate() + ' ' + months[today.getMonth()] + ' ' + today.getFullYear();
  var markDate = pad(today.getDate()) + ' ' + months[today.getMonth()].slice(0, 3).toUpperCase() + ' ' + today.getFullYear();
  var dateEl = form.querySelector('[data-lt-date]');
  if (dateEl) {
    dateEl.textContent = longDate;
    dateEl.setAttribute('datetime', today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate()));
  }
  document.querySelectorAll('[data-lt-markdate]').forEach(function (n) { n.textContent = markDate; });

  /* ---------- the signature follows the name ---------- */

  function sign() { if (sig && nameIn) sig.textContent = nameIn.value.trim(); }
  if (nameIn) { nameIn.addEventListener('input', sign); sign(); }

  /* ---------- the ruled lines grow with the message ---------- */

  var sizesItself = window.CSS && CSS.supports && CSS.supports('field-sizing', 'content');
  function grow() {
    if (sizesItself || !message) return;
    message.style.height = 'auto';
    message.style.height = message.scrollHeight + 'px';
  }
  if (message) { message.addEventListener('input', grow); grow(); }

  /* ---------- sending ---------- */

  if (!window.fetch || !window.URLSearchParams) return;   // the plain POST still works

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
      note.textContent = 'Sent.';
      return mail().then(done, done);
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

  function done() {
    form.hidden = true;
    form.classList.remove('is-mailing');
    sent.hidden = false;
    if (!calm && sent.animate) {
      sent.animate([{ opacity: 0, transform: 'translateY(14px) scale(.98)' }, { opacity: 1, transform: 'none' }],
        { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
    sent.focus();
  }

  /* ---------- the fold, the envelope, the stamp, the flight ---------- */

  function el(tag, cls, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }
  function box(n, x, y, w, h) {
    n.style.left = x + 'px'; n.style.top = y + 'px';
    n.style.width = w + 'px'; n.style.height = h + 'px';
  }
  function play(n, frames, ms, delay, easing, fill) {
    return n.animate(frames, { duration: ms, delay: delay || 0, easing: easing || 'linear', fill: fill || 'both' });
  }
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svg(markup, viewBox, cls, parent, stretch) {
    var s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', viewBox);
    if (stretch) s.setAttribute('preserveAspectRatio', 'none');
    if (cls) s.setAttribute('class', cls);
    s.innerHTML = markup;
    if (parent) parent.appendChild(s);
    return s;
  }

  // A copy of the letter as it stands, for the folding. Ids and names come off so nothing clashes.
  function copyLetter() {
    var copy = form.cloneNode(true);
    copy.removeAttribute('name');
    copy.removeAttribute('data-netlify');
    copy.setAttribute('inert', '');
    copy.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
    copy.querySelectorAll('[name]').forEach(function (n) { n.removeAttribute('name'); });
    var area = copy.querySelector('textarea');
    if (area && message) { area.value = message.value; area.style.height = message.getBoundingClientRect().height + 'px'; }
    return copy;
  }

  function mail() {
    if (calm || !form.animate) return Promise.resolve();
    return new Promise(function (resolve) {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      var r = form.getBoundingClientRect();
      var vw = window.innerWidth, vh = window.innerHeight;
      var W = r.width, H = r.height, third = H / 3;

      // Where it all happens: the folded letter is s times its size, the envelope a little bigger.
      // On a phone the folded letter is nearly square, so it gets a roomier envelope.
      var narrow = W < 520;
      var s = Math.min(1, 380 / W, (vw * (narrow ? 0.62 : 0.78)) / W, (vh * 0.3) / third);
      var EW = W * s * (narrow ? 1.25 : 1.1), EH = Math.max(third * s * 1.3, EW / 2.2);
      var ex = vw / 2, ey = vh * 0.55;
      var cx = ex, cy = ey - (third * s / 2 + EH * 0.22);   // folded letter waits just above the envelope

      var scene = el('div', 'lt-scene', desk);          // flies
      scene.setAttribute('aria-hidden', 'true');
      scene.style.transformOrigin = ex + 'px ' + ey + 'px';
      var group = el('div', 'lt-scene', scene);         // turns over
      group.style.position = 'absolute';
      group.style.zIndex = 'auto';                      // the stamp and postmark go on top of it
      group.style.transformOrigin = ex + 'px ' + ey + 'px';
      var backside = el('div', 'lt-scene', group);      // the open envelope with the letter going in
      backside.style.position = 'absolute';
      backside.style.zIndex = 'auto';

      var envX = ex - EW / 2, envY = ey - EH / 2;
      var back = el('div', 'lt-env-back', backside); box(back, envX, envY, EW, EH); back.style.zIndex = 1;
      var flap = el('div', 'lt-env-flap', backside); box(flap, envX, envY, EW, EH * 0.62); flap.style.zIndex = 2;
      svg('<path d="M0 0H100L54 95Q50 100 46 95Z" fill="#e3d3b4"/>', '0 0 100 100', '', flap, true);

      // The letter, cut into three strips that fold like paper.
      var fold = el('div', 'lt-fold', backside); box(fold, r.left, r.top, W, H); fold.style.zIndex = 3;
      var copy = copyLetter();
      var strips = [];
      [1, 2, 0].forEach(function (i) {                  // middle, bottom, then top: the top lands last, on top
        var strip = el('div', 'lt-panel', fold);
        strip.style.top = (i * third) + 'px';
        strip.style.height = third + 'px';
        strip.style.transformOrigin = i === 2 ? '50% 0' : '50% 100%';
        var face = el('div', 'lt-face', strip);
        var page = i === 1 ? copy : copy.cloneNode(true);
        page.style.top = (-i * third) + 'px';
        page.style.width = W + 'px';
        page.style.height = H + 'px';
        face.appendChild(page);
        var shade = el('div', 'lt-shade', face);
        var backFace = i !== 1 ? el('div', 'lt-back', strip) : null;   // the middle never turns over
        strips[i] = { strip: strip, shade: shade, face: face, back: backFace };
      });

      var pocket = el('div', 'lt-env-pocket', backside); box(pocket, envX, envY, EW, EH); pocket.style.zIndex = 4;
      svg('<path d="M0 0 52 56 0 100Z" fill="#efe2c8"/><path d="M100 0 48 56 100 100Z" fill="#ebddc0"/><path d="M0 100 50 44 100 100Z" fill="#f3e8d3"/>', '0 0 100 100', '', pocket, true);

      // The front of the envelope, seen once it turns over.
      var front = el('div', 'lt-env-front', group); box(front, envX, envY, EW, EH);
      var from = el('p', 'lt-env-from', front);
      from.textContent = nameIn && nameIn.value.trim() ? 'From ' + nameIn.value.trim() : '';
      var to = el('p', 'lt-env-to', front);
      to.innerHTML = 'Rehan Ali<small>Dubai</small>';
      var scale = Math.max(0.7, Math.min(1.25, EW / 360));
      to.style.fontSize = (26 * scale) + 'px';
      var slotW = 48 * scale, slotH = slotW * 100 / 84;
      var slotX = envX + EW - slotW - 12 * scale, slotY = envY + 10 * scale;
      var mark = svg('<circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="24"/><text x="50" y="48" text-anchor="middle">POSTED</text><text class="lt-mark-date" x="50" y="60" text-anchor="middle">' + markDate + '</text><path d="M84 38q7-5 13 0t13 0t13 0M84 50q7-5 13 0t13 0t13 0M84 62q7-5 13 0t13 0t13 0"/>', '0 0 128 100', 'lt-env-mark', scene);
      mark.style.position = 'absolute';
      box(mark, slotX - 50 * scale, slotY + slotH * 0.42, 84 * scale * 1.28, 84 * scale);

      // The stamp on the desk lifts off and lands in the corner.
      var landed = el('div', 'lt-env-stamp');
      scene.insertBefore(landed, scene.firstChild);    // under the lifted letter until it is picked up
      landed.innerHTML = stamp ? stamp.innerHTML : '';
      box(landed, slotX, slotY, slotW, slotH);
      landed.style.height = 'auto';
      var sr = stamp ? stamp.getBoundingClientRect() : { left: slotX, top: slotY - 200, width: slotW, height: slotH };
      var sdx = (sr.left + sr.width / 2) - (slotX + slotW / 2), sdy = (sr.top + sr.height / 2) - (slotY + slotH / 2);
      var sk = (stamp ? stamp.offsetWidth : slotW) / slotW;

      form.classList.add('is-mailing');

      // ---- timeline (ms) ----
      var soft = 'cubic-bezier(.45,.05,.3,1)', out = 'cubic-bezier(.16,1,.3,1)';
      var dx = cx - (r.left + W / 2), dy1 = cy - (r.top + H / 2), dy2 = ey + EH * 0.04 - (r.top + H / 2);

      // Folds: bottom up, then top down, while the sheet shrinks to the middle of the screen.
      play(fold, [
        { transform: 'none', easing: out },
        { transform: 'translate(' + dx + 'px,' + dy1 + 'px) scale(' + s + ')', offset: 0.72, easing: 'cubic-bezier(.5,0,.3,1)' },
        { transform: 'translate(' + dx + 'px,' + dy2 + 'px) scale(' + s + ')' }
      ], 1250, 0);
      play(strips[2].strip, [{ transform: 'perspective(1800px) rotateX(0deg)' }, { transform: 'perspective(1800px) rotateX(180deg)' }], 500, 90, soft);
      play(strips[2].shade, [{ opacity: 0 }, { opacity: 0.35 }], 500, 90, soft);
      play(strips[0].strip, [{ transform: 'perspective(1800px) rotateX(0deg)' }, { transform: 'perspective(1800px) rotateX(-180deg)' }], 500, 470, soft);
      play(strips[0].shade, [{ opacity: 0 }, { opacity: 0.35 }], 500, 470, soft);
      // Front and back trade places as each strip passes edge-on (WebKit ignores backface-visibility here).
      [[2, 90], [0, 470]].forEach(function (f) {
        var st = strips[f[0]];
        play(st.face, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], 500, f[1], soft);
        play(st.back, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], 500, f[1], soft);
      });
      play(strips[1].shade, [{ opacity: 0 }, { opacity: 0.12 }], 900, 90);

      // The envelope comes up from below, flap open.
      [back, pocket].forEach(function (n) {
        play(n, [{ opacity: 0, transform: 'translateY(60px)' }, { opacity: 1, transform: 'none' }], 420, 600, out);
      });
      play(flap, [
        { opacity: 0, transform: 'translateY(60px) perspective(900px) rotateX(180deg)' },
        { opacity: 1, transform: 'perspective(900px) rotateX(180deg)' }
      ], 420, 600, out);

      // Letter in (the fold keyframes above), then the flap shuts over it.
      play(flap, [{ zIndex: 2 }, { zIndex: 5 }], 10, 1250, 'step-start');   // the flap goes over the letter once it is in
      play(flap, [{ transform: 'perspective(900px) rotateX(180deg)' }, { transform: 'perspective(900px) rotateX(0deg)' }], 320, 1260, 'cubic-bezier(.5,0,.2,1)', 'forwards');

      // Over it goes, to its front.
      play(group, [
        { transform: 'perspective(1400px) rotateY(0deg)', easing: 'cubic-bezier(.5,0,1,1)' },
        { transform: 'perspective(1400px) rotateY(90deg)', offset: 0.5 },
        { transform: 'perspective(1400px) rotateY(-90deg)', offset: 0.5, easing: 'cubic-bezier(0,0,.4,1)' },
        { transform: 'perspective(1400px) rotateY(0deg)' }
      ], 420, 1560);
      play(backside, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], 420, 1560);
      play(front, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], 420, 1560);

      // The stamp: up off the desk, across, and down with a thump. Then the postmark.
      play(landed, [
        { transform: 'translate(' + sdx + 'px,' + sdy + 'px) scale(' + sk + ') rotate(7deg)', opacity: 1, easing: 'cubic-bezier(.3,.6,.4,1)' },
        { transform: 'translate(' + sdx * 0.35 + 'px,' + (sdy * 0.35 - 40) + 'px) scale(' + (1.35 * Math.max(1, sk * 0.7)) + ') rotate(-8deg)', offset: 0.62, easing: 'cubic-bezier(.6,0,.9,.6)' },
        { transform: 'translate(0,0) scale(1) rotate(-3deg)' }
      ], 520, 1500);
      play(landed, [{ zIndex: 0 }, { zIndex: 10 }], 10, 1500, 'step-start');
      play(mark, [
        { opacity: 0, transform: 'scale(1.35) rotate(-14deg)' },
        { opacity: 0.82, transform: 'scale(1) rotate(-10deg)' }
      ], 160, 2030, 'cubic-bezier(.3,0,.7,1)');

      // Off it goes: a small wind-up, then up and away to the right.
      var flyX = vw - envX + 60, flyY = -(envY + EH + 120);
      var flight = play(scene, [
        { transform: 'none', easing: 'cubic-bezier(.3,0,.4,1)' },
        { transform: 'translate(-8px, 14px) rotate(3deg) scale(1.02)', offset: 0.2, easing: 'cubic-bezier(.6,0,.85,.4)' },
        { transform: 'translate(' + flyX + 'px,' + flyY + 'px) rotate(-22deg) scale(.6)' }
      ], 620, 2160, 'linear', 'forwards');

      if (stamp) stamp.classList.add('is-used');

      var finish = function () { scene.remove(); resolve(); };
      flight.finished.then(finish, finish);
    });
  }
})();
