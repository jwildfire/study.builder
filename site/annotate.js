/* annotate.js: numbered notes pinned over a live part of a page. Plain
   JavaScript, no dependency; the home page loads it with a script tag.

     const notes = annotate(frame, [{ target, title, text, go }], list, { toggle, shown, onToggle });
     notes.place();      // place the pins again now
     notes.show(false);  // take the pins away (true puts them back)
     notes.destroy();    // remove everything this made

   frame   the element the live part is drawn in.
   note    target  a selector, or a list of selectors tried in order: the note
                   is about the first visible match inside the frame.
           title   two to four words.
           text    one sentence.
           go      optional: what "Show me" presses, in order. Each step is a
                   selector, or a list of selectors tried in order. Then the
                   target is scrolled into view and ringed.
           show    optional: true gives "Show me" with nothing to press; it
                   only brings the target into view and rings it.
   list    an ol: it is filled with one li[data-note=N] a note.
   toggle  optional: a button that shows or hides the notes and the pins. It
           says "Hide notes" or "Show notes" and carries aria-expanded; the
           page hides the list itself (onToggle tells it when).
   shown   optional: false starts with the notes hidden.
   onToggle optional: called with true or false each time they are shown or
           hidden, and once at the start.

   Pointing at or focusing a note lights its pin, and a pin lights its note.

   Each note has a pin, button.pin[data-pin=N], at the top-left corner of its
   target. Where the target is not drawn but the first step of `go` is (the
   tab that opens it), the pin stands in on that step, and gives way if it
   would crowd a pin that is on its own target. Where neither is drawn, the
   pin is hidden and the li gets data-missing: the note still reads.

   A pin is also hidden while its target is covered: cut off by a box that
   clips it, or under something drawn over it, such as a bar that sticks to
   the edge of the window. It comes back when the target is in view again.

   "Show me" first opens a box that cuts its target off, where a button
   names that box with aria-controls and is aria-expanded="false" (the home
   page's "Show all" under a long list).

   The part itself is never changed. The pins, their cards and the ring are
   this script's own elements, in a layer laid over the frame; the part may
   redraw itself as often as it likes and the pins follow, at most once a
   frame, reading every position before writing any. */
(function () {
  'use strict';

  const PIN = 24; // the pin's size, in pixels, as site.css draws it
  // How far a pin's box reaches into its part's top-left corner: the round
  // pin itself only touches the corner.
  const INTO = 4;
  // A control's words sit inside its own padding, so its pin may reach further
  // down into it, and keep clear of a line of text just above it.
  const CONTROL = 'button, a[href], [role="tab"], select, input';
  const DEEP = 14;
  const MARGIN = 8; // the least room a card keeps from the window's edge
  let made = 0;

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const list = (one) => (one === undefined || one === null ? [] : [].concat(one));

  function annotate(frame, notes, into, options) {
    const opts = options || {};
    const doc = frame.ownerDocument;
    const win = doc.defaultView;
    const id = 'note' + (made += 1);
    if (win.getComputedStyle(frame).position === 'static') frame.style.position = 'relative';

    const layer = doc.createElement('div');
    layer.className = 'pins';
    const ring = doc.createElement('div');
    ring.className = 'pin-ring';
    ring.hidden = true;
    ring.setAttribute('aria-hidden', 'true');
    layer.append(ring);

    into.replaceChildren();
    const items = notes.map((note, index) => {
      const n = index + 1;

      const card = doc.createElement('div');
      card.className = 'pin-card';
      card.hidden = true;
      const cardTitle = doc.createElement('strong');
      cardTitle.textContent = note.title;
      const cardText = doc.createElement('span');
      cardText.id = id + '-' + n;
      cardText.setAttribute('role', 'tooltip');
      cardText.textContent = note.text;
      card.append(cardTitle, cardText);

      const pin = doc.createElement('button');
      pin.type = 'button';
      pin.className = 'pin';
      pin.dataset.pin = String(n);
      pin.textContent = String(n);
      pin.hidden = true;
      pin.setAttribute('aria-label', 'Note ' + n + ': ' + note.title);
      pin.setAttribute('aria-describedby', cardText.id);
      layer.append(pin, card);

      const li = doc.createElement('li');
      li.dataset.note = String(n);
      const badge = doc.createElement('span');
      badge.className = 'note-n';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = String(n);
      const words = doc.createElement('div');
      words.className = 'note-words';
      const title = doc.createElement('strong');
      title.textContent = note.title;
      const text = doc.createElement('p');
      text.textContent = note.text;
      words.append(title, text);
      let show = null;
      if (list(note.go).length || note.show) {
        show = doc.createElement('button');
        show.type = 'button';
        show.className = 'button quiet note-go';
        show.dataset.go = String(n);
        show.textContent = 'Show me';
        show.setAttribute('aria-label', 'Show me: ' + note.title);
        words.append(show);
      }
      li.append(badge, words);
      into.append(li);
      return { note, n, pin, card, li, show, anchor: null, x: 0, y: 0 };
    });
    frame.append(layer);

    // Finding what a note is about: inside the frame, never in this layer,
    // and only where it can be seen.
    const ours = (element) => layer.contains(element);
    const visible = (element) => {
      if (!element.isConnected) return false;
      if (
        element.checkVisibility &&
        !element.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true })
      )
        return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const find = (selectors) => {
      for (const selector of list(selectors)) {
        let found;
        try {
          found = frame.querySelectorAll(selector);
        } catch {
          continue;
        }
        for (const element of found) if (!ours(element) && visible(element)) return element;
      }
      return null;
    };
    // The part of an element that is not scrolled out of a box that clips it.
    // A box that fades out its lower edge says how far with --annotate-fade
    // (in px); what is under the fade counts as cut off.
    const fadeOf = (style) => parseFloat(style.getPropertyValue('--annotate-fade')) || 0;
    const seen = (element) => {
      const rect = element.getBoundingClientRect();
      let { top, left, right, bottom } = rect;
      for (let up = element.parentElement; up && up !== frame; up = up.parentElement) {
        const style = win.getComputedStyle(up);
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
        const box = up.getBoundingClientRect();
        if (style.overflowX !== 'visible') {
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
        }
        if (style.overflowY !== 'visible') {
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom - fadeOf(style));
        }
      }
      return right - left < 1 || bottom - top < 1 ? null : { top, left, right, bottom };
    };
    // The part of an element a reader can see: not cut off, and not under
    // something else drawn over its top-left corner, where its pin goes.
    const clear = (element) => {
      const rect = seen(element);
      if (!rect || !doc.elementsFromPoint) return rect;
      const x = rect.left + Math.min(10, (rect.right - rect.left) / 2);
      const y = rect.top + Math.min(10, (rect.bottom - rect.top) / 2);
      // Off the screen there is nothing to test, and nothing to see either.
      if (x < 0 || y < 0 || x >= win.innerWidth || y >= win.innerHeight) return rect;
      const hit = doc.elementsFromPoint(x, y).find((one) => !ours(one));
      if (!hit || hit === element || element.contains(hit) || hit.contains(element)) return rect;
      return null;
    };
    const waitFor = async (selectors, ms) => {
      const until = Date.now() + ms;
      for (;;) {
        const found = find(selectors);
        if (found || Date.now() >= until) return found;
        await wait(50);
      }
    };
    // A box that cuts an element off, and that a closed button opens, is
    // opened: the button names the box by aria-controls.
    const reveal = (element) => {
      const rect = element.getBoundingClientRect();
      let opened = false;
      for (
        let up = element.parentElement;
        up && up !== frame.parentElement;
        up = up.parentElement
      ) {
        if (!up.id) continue;
        const style = win.getComputedStyle(up);
        if (style.overflowY === 'visible') continue;
        const box = up.getBoundingClientRect();
        if (rect.top >= box.top && rect.bottom <= box.bottom - fadeOf(style)) continue;
        const opener = [...doc.querySelectorAll('[aria-controls][aria-expanded="false"]')].find(
          (one) => one.getAttribute('aria-controls').split(/\s+/).includes(up.id)
        );
        if (opener) {
          opener.click();
          opened = true;
        }
      }
      return opened;
    };
    // Scroll an element into the middle of the window, or its top near the
    // top if it is tall, unless it is already in sight and not covered.
    const bringIntoView = (element) => {
      const rect = element.getBoundingClientRect();
      const down = win.innerHeight;
      if (clear(element) && rect.top >= 0 && rect.bottom <= down) return;
      const tall = rect.height > down * 0.6;
      let inner = false;
      for (let up = element.parentElement; up && up !== frame; up = up.parentElement)
        if (/auto|scroll/.test(win.getComputedStyle(up).overflowY)) inner = true;
      if (inner) element.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest' });
      else win.scrollTo({ top: win.scrollY + rect.top - (tall ? 24 : (down - rect.height) / 2) });
    };
    // A tab, a toggle or a row that is already open is not pressed again.
    const isOn = (element) =>
      element.getAttribute('aria-selected') === 'true' ||
      element.getAttribute('aria-pressed') === 'true' ||
      element.getAttribute('aria-expanded') === 'true' ||
      element.hasAttribute('aria-current');

    let pinsOn = true;
    let open = null; // the item whose card is showing
    let stuck = false; // the card was pressed open, not only pointed at
    let ringed = null; // the item whose part is ringed
    let ringTimer = 0;
    let queued = false;

    // Where one note's pin goes: on its target when the target can be seen,
    // else on the first step of `go` when that can.
    const measure = (item) => {
      const target = find(item.note.target);
      const first = list(item.note.go)[0];
      const step = first ? find(first) : null;
      let rect = target && clear(target);
      const own = Boolean(rect);
      let at = own ? target : null;
      if (!own && step) {
        rect = clear(step);
        at = rect ? step : null;
      }
      return { item, target, step, at, rect, own, x: 0, y: 0, drawn: false };
    };

    function place() {
      queued = false;
      if (!layer.isConnected) return;
      // Read every position first, then write: one layout a pass, however many notes.
      const box = layer.getBoundingClientRect();
      const plans = items.map(measure);
      const right = Math.max(0, box.width - PIN);
      const bottom = Math.max(0, box.height - PIN);
      const taken = [];
      const clash = (x, y) =>
        taken.some((one) => Math.abs(one.x - x) < PIN + 2 && Math.abs(one.y - y) < PIN + 2);
      // Pins on their own targets first; then pins standing in on a tab, which
      // give way rather than crowd.
      for (const own of [true, false]) {
        for (const plan of plans) {
          if (!pinsOn || !plan.rect || plan.own !== own) continue;
          // The pin sits just above and left of the part, so it hides almost none of it.
          const home = clamp(Math.round(plan.rect.left - box.left - PIN + INTO), 0, right);
          let x = home;
          const down = plan.at.matches(CONTROL)
            ? clamp((plan.rect.bottom - plan.rect.top) / 2 - 4, INTO, DEEP)
            : INTO;
          let y = clamp(Math.round(plan.rect.top - box.top - PIN + down), 0, bottom);
          if (!own && clash(x, y)) continue;
          // Two pins never sit on each other: a later one moves along.
          for (let tries = 0; tries < 16 && clash(x, y); tries += 1) {
            if (x + PIN + 2 <= right) x += PIN + 2;
            else {
              x = home;
              y = clamp(y + PIN + 2, 0, bottom);
            }
          }
          taken.push({ x, y });
          Object.assign(plan, { x, y, drawn: true });
        }
      }
      const ringPlan = ringed ? plans.find((plan) => plan.item === ringed) : null;

      for (const plan of plans) {
        const { item } = plan;
        item.anchor = plan.at || plan.target || plan.step;
        item.li.toggleAttribute('data-missing', !item.anchor);
        if (item.show) item.show.disabled = !item.anchor;
        item.pin.hidden = !plan.drawn;
        if (plan.drawn) {
          item.x = plan.x;
          item.y = plan.y;
          item.pin.style.left = plan.x + 'px';
          item.pin.style.top = plan.y + 'px';
        }
      }
      if (ringPlan) ringAt(ringPlan.at ? ringPlan.rect : null, box);
      if (open) placeCard(open, box);
    }
    const schedule = () => {
      if (queued) return;
      queued = true;
      win.requestAnimationFrame(place);
    };

    function drawRing(item) {
      const rect = item.anchor && item.anchor.isConnected ? seen(item.anchor) : null;
      ringAt(rect, layer.getBoundingClientRect());
    }
    function ringAt(rect, box) {
      if (!rect) {
        ring.hidden = true;
        return;
      }
      const left = clamp(rect.left - box.left - 4, 0, box.width);
      const top = clamp(rect.top - box.top - 4, 0, box.height);
      const right = clamp(rect.right - box.left + 4, 0, box.width);
      const bottom = clamp(rect.bottom - box.top + 4, 0, box.height);
      ring.style.left = Math.round(left) + 'px';
      ring.style.top = Math.round(top) + 'px';
      ring.style.width = Math.round(right - left) + 'px';
      ring.style.height = Math.round(bottom - top) + 'px';
      ring.hidden = false;
    }
    function ringOn(item) {
      clearTimeout(ringTimer);
      if (ringed && ringed !== item) {
        ringed.li.removeAttribute('data-active');
        ringed.pin.removeAttribute('data-active');
      }
      ringed = item;
      item.li.setAttribute('data-active', '');
      item.pin.setAttribute('data-active', '');
      drawRing(item);
    }
    function ringOff(item) {
      if (ringed !== item) return;
      clearTimeout(ringTimer);
      ringed = null;
      ring.hidden = true;
      item.li.removeAttribute('data-active');
      item.pin.removeAttribute('data-active');
      if (open && open !== item) ringOn(open);
    }

    function placeCard(item, known) {
      const { card, pin } = item;
      if (pin.hidden) {
        closeCard();
        return;
      }
      const box = known || layer.getBoundingClientRect();
      const at = { left: box.left + item.x, top: box.top + item.y, bottom: box.top + item.y + PIN };
      const across = doc.documentElement.clientWidth;
      const down = win.innerHeight;
      const width = Math.min(288, across - 2 * MARGIN);
      card.style.width = width + 'px';
      const left = clamp(at.left - 8, MARGIN, across - MARGIN - width);
      const height = card.offsetHeight;
      let top = at.bottom + 6;
      if (top + height > down - MARGIN && at.top - 6 - height >= MARGIN) top = at.top - 6 - height;
      card.style.left = Math.round(left - box.left) + 'px';
      card.style.top = Math.round(top - box.top) + 'px';
    }
    function openCard(item, stick) {
      if (open && open !== item) closeCard();
      open = item;
      stuck = Boolean(stick);
      item.card.hidden = false;
      placeCard(item);
      ringOn(item);
    }
    function closeCard() {
      if (!open) return;
      const item = open;
      open = null;
      stuck = false;
      item.card.hidden = true;
      ringOff(item);
    }

    async function showMe(item) {
      let pressed = false;
      for (const step of list(item.note.go)) {
        const element = await waitFor(step, pressed ? 1500 : 0);
        if (!element || isOn(element)) continue;
        element.click();
        pressed = true;
        await wait(60);
      }
      const target = await waitFor(item.note.target, pressed ? 1500 : 0);
      place();
      const anchor = target || item.anchor;
      if (!anchor) return;
      if (reveal(anchor)) await wait(60);
      bringIntoView(anchor);
      place();
      if (target) item.anchor = target;
      ringOn(item);
      ringTimer = setTimeout(() => ringOff(item), 4000);
    }

    for (const item of items) {
      const { pin, li, show } = item;
      pin.addEventListener('pointerenter', () => {
        if (open !== item) openCard(item, false);
      });
      pin.addEventListener('pointerleave', () => {
        if (open === item && !stuck) closeCard();
      });
      pin.addEventListener('focus', () => {
        if (open !== item) openCard(item, false);
      });
      pin.addEventListener('blur', (event) => {
        if (open !== item) return;
        const away = event.relatedTarget && !layer.contains(event.relatedTarget);
        if (!stuck || away) closeCard();
      });
      pin.addEventListener('click', () => {
        if (open === item && stuck) closeCard();
        else openCard(item, true);
      });
      li.addEventListener('pointerenter', () => ringOn(item));
      li.addEventListener('pointerleave', () => ringOff(item));
      li.addEventListener('focusin', () => ringOn(item));
      li.addEventListener('focusout', () => ringOff(item));
      if (show) show.addEventListener('click', () => showMe(item));
    }

    const onKey = (event) => {
      if (event.key === 'Escape' && open) closeCard();
    };
    const onPointerDown = (event) => {
      if (!open) return;
      if (open.pin.contains(event.target) || open.card.contains(event.target)) return;
      closeCard();
    };
    doc.addEventListener('keydown', onKey);
    doc.addEventListener('pointerdown', onPointerDown, true);

    // The part redraws itself on every change: follow it. Changes inside this
    // layer are ours and are not followed, or the pins would chase themselves.
    const watcher = new MutationObserver((records) => {
      if (records.some((record) => !ours(record.target))) schedule();
    });
    watcher.observe(frame, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true
    });
    const sizes = new ResizeObserver(schedule);
    sizes.observe(frame);
    win.addEventListener('resize', schedule);
    // A part may stick to the top of the window as the page scrolls.
    win.addEventListener('scroll', schedule, { capture: true, passive: true });
    if (doc.fonts) {
      doc.fonts.ready.then(schedule);
      doc.fonts.addEventListener('loadingdone', schedule);
    }

    const toggle = opts.toggle || null;
    function showPins(on) {
      pinsOn = Boolean(on);
      if (toggle) {
        toggle.setAttribute('aria-expanded', String(pinsOn));
        toggle.textContent = pinsOn ? 'Hide notes' : 'Show notes';
      }
      if (!pinsOn) {
        closeCard();
        if (ringed) ringOff(ringed);
      }
      if (typeof opts.onToggle === 'function') opts.onToggle(pinsOn);
      place();
    }
    const onToggle = () => showPins(!pinsOn);
    if (toggle) toggle.addEventListener('click', onToggle);
    showPins(opts.shown !== false);

    schedule();

    return {
      place,
      show: showPins,
      destroy() {
        clearTimeout(ringTimer);
        watcher.disconnect();
        sizes.disconnect();
        win.removeEventListener('resize', schedule);
        win.removeEventListener('scroll', schedule, { capture: true });
        doc.removeEventListener('keydown', onKey);
        doc.removeEventListener('pointerdown', onPointerDown, true);
        if (doc.fonts) doc.fonts.removeEventListener('loadingdone', schedule);
        if (toggle) toggle.removeEventListener('click', onToggle);
        layer.remove();
        into.replaceChildren();
      }
    };
  }

  window.annotate = annotate;
})();
