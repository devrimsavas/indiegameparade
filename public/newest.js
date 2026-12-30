// The newest games slide by, one every 6 seconds. It stops while someone points at it, picks one, or presses Pause.
// Without JavaScript the row can still be scrolled.
(() => {
  const box = document.querySelector('[data-newest]');
  if (!box) return;
  const track = box.querySelector('[data-track]');
  const slides = [...track.children];
  const dots = [...box.querySelectorAll('[data-go]')];
  const button = box.querySelector('[data-pause]');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let playing = false;
  const play = (on) => {
    playing = on;
    button.innerHTML = `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${on ? 'pause' : 'play'}"/></svg>${on ? 'Pause' : 'Play'}`;
  };
  if (track.scrollWidth <= track.clientWidth) return; // all of them fit

  // Copies of all games before the first and after the last, so the row goes round and is always full.
  const count = slides.length;
  const copies = () => slides.map((slide) => {
    const copy = slide.cloneNode(true);
    copy.ariaHidden = 'true';
    for (const el of copy.querySelectorAll('a, button')) el.tabIndex = -1;
    return copy;
  });
  track.prepend(...copies());
  track.append(...copies());
  const all = [...track.children];
  let at = count;
  const edge = () => parseFloat(getComputedStyle(track).paddingLeft);
  const place = (n) => all[n].offsetLeft - track.offsetLeft - track.clientLeft - edge();
  const jump = (n) => track.scrollTo({ left: place(n), behavior: 'instant' });
  const go = (n) => track.scrollTo({ left: place(n), behavior: still ? 'instant' : 'smooth' });
  const mark = () => {
    at = all.reduce((best, _, n) => (Math.abs(place(n) - track.scrollLeft) < Math.abs(place(best) - track.scrollLeft) ? n : best), at);
    dots.forEach((dot, n) => dot.toggleAttribute('aria-current', n === at % count));
  };
  /** Back to the same game in the middle set. Nobody sees it. */
  const settle = () => { const home = count + (at % count); if (at !== home) { jump(home); at = home; } };
  const step = (by) => { settle(); go(at + by); };
  let quiet;
  track.addEventListener('scroll', () => { mark(); clearTimeout(quiet); quiet = setTimeout(settle, 140); }, { passive: true });
  for (const arrow of box.querySelectorAll('[data-step]')) arrow.addEventListener('click', () => { play(false); step(Number(arrow.dataset.step)); });
  dots.forEach((dot, i) => dot.addEventListener('click', () => { play(false); settle(); go(count + i); }));
  button.addEventListener('click', () => play(!playing));
  let held = false;
  track.addEventListener('pointerenter', (e) => { held = e.pointerType === 'mouse'; });
  track.addEventListener('pointerleave', () => { held = false; });
  track.addEventListener('touchstart', () => play(false), { passive: true });
  track.addEventListener('focusin', () => { held = true; });
  track.addEventListener('focusout', () => { held = false; });

  box.querySelector('[data-steer]').hidden = false;
  jump(at);
  mark();
  new ResizeObserver(() => jump(at)).observe(track);
  play(!still);
  setInterval(() => { if (playing && !held && !document.hidden) step(1); }, 6000);
})();
