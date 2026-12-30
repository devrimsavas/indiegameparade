// The newest games take turns in the big picture. It stops while someone points at it, picks one, or presses Pause.
// Without JavaScript the first one stays, and the small pictures open the games.
(() => {
  const box = document.querySelector('[data-newest]');
  if (!box) return;
  const slides = [...box.querySelectorAll('.slide')];
  const small = [...box.querySelectorAll('.line a')];
  const button = box.querySelector('[data-pause]');
  let at = 0;
  let playing = slides.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let held = false;

  const go = (n) => {
    at = n;
    for (const list of [slides, small]) list.forEach((el, i) => el.toggleAttribute('data-on', i === n));
    slides[(n + 1) % slides.length].querySelectorAll('img').forEach((img) => { img.loading = 'eager'; }); // ready before its turn
  };
  const label = () => {
    const icon = playing ? 'pause' : 'play';
    button.innerHTML = `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${icon}"/></svg>${playing ? 'Pause' : 'Play'}`;
    box.toggleAttribute('data-playing', playing);
  };
  button.hidden = slides.length < 2;
  button.addEventListener('click', () => { playing = !playing; label(); });
  small.forEach((link, i) => link.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || (i === at && !playing)) return; // picked already: open the game
    e.preventDefault();
    playing = false;
    label();
    go(i);
  }));
  // The game's own pictures: one click shows it large.
  for (const link of box.querySelectorAll('.shots-of a')) link.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    playing = false;
    label();
    const slide = link.closest('.slide');
    slide.querySelector('.sharp').src = link.href;
    slide.querySelector('.blur').src = link.firstElementChild.src;
    for (const other of link.parentElement.children) other.toggleAttribute('data-on', other === link);
  });
  const stage = box.querySelector('.stage');
  stage.addEventListener('pointerenter', (e) => { held = e.pointerType === 'mouse'; });
  stage.addEventListener('pointerleave', () => { held = false; });
  stage.addEventListener('focusin', () => { held = true; });
  stage.addEventListener('focusout', () => { held = false; });
  go(0);
  label();
  setInterval(() => { if (playing && !held && !document.hidden) go((at + 1) % slides.length); }, 6000);
})();
