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

  // A click on one of a game's own pictures shows it large.
  track.addEventListener('click', (e) => {
    const link = e.target.closest('.shots-of a');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    play(false);
    const slide = link.closest('.slide');
    slide.querySelector('.sharp').src = link.href;
    slide.querySelector('.blur').src = link.firstElementChild.src;
    for (const other of link.parentElement.children) other.toggleAttribute('data-on', other === link);
  });

  let playing = false;
  const play = (on) => {
    playing = on;
    button.innerHTML = `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${on ? 'pause' : 'play'}"/></svg>${on ? 'Pause' : 'Play'}`;
  };
  if (slides.length < 2) return;

  // Copies of all games behind the last one, so the row goes round without running back.
  for (const slide of slides) {
    const copy = slide.cloneNode(true);
    copy.inert = true;
    track.append(copy);
  }
  const all = [...track.children];
  const place = (n) => all[n].offsetLeft - all[0].offsetLeft;
  const now = () => all.reduce((best, _, n) => (Math.abs(place(n) - track.scrollLeft) < Math.abs(place(best) - track.scrollLeft) ? n : best), 0);
  const jump = (n) => track.scrollTo({ left: place(n), behavior: 'instant' });
  const mark = () => { const at = now() % slides.length; dots.forEach((dot, i) => dot.toggleAttribute('aria-current', i === at)); };
  const go = (n) => track.scrollTo({ left: place(n), behavior: still ? 'instant' : 'smooth' });
  const step = (by) => {
    const at = now();
    if (at + by < 0) { jump(at + slides.length); go(at + slides.length + by); } else go(at + by);
  };
  let settle;
  track.addEventListener('scroll', () => {
    mark();
    clearTimeout(settle);
    settle = setTimeout(() => { if (now() >= slides.length) jump(now() - slides.length); }, 120); // the same game, at the start of the row
  }, { passive: true });

  for (const arrow of box.querySelectorAll('[data-step]')) arrow.addEventListener('click', () => { play(false); step(Number(arrow.dataset.step)); });
  dots.forEach((dot, i) => dot.addEventListener('click', () => { play(false); go(i); }));
  button.addEventListener('click', () => play(!playing));
  let held = false;
  track.addEventListener('pointerenter', (e) => { held = e.pointerType === 'mouse'; });
  track.addEventListener('pointerleave', () => { held = false; });
  track.addEventListener('touchstart', () => play(false), { passive: true });
  track.addEventListener('focusin', () => { held = true; });
  track.addEventListener('focusout', () => { held = false; });

  box.querySelector('[data-steer]').hidden = false;
  mark();
  play(!still);
  setInterval(() => { if (playing && !held && !document.hidden) step(1); }, 6000);
})();
