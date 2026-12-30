// The filter window: opens it where the browser cannot do that by itself, and shows how many games the choices give.
(() => {
  const box = document.getElementById('filters');
  const form = box.querySelector('[data-filters]');
  const show = form.querySelector('[data-show]');
  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    for (const button of document.querySelectorAll('[commandfor=filters]')) button.addEventListener('click', () => (button.getAttribute('command') === 'close' ? box.close() : box.showModal()));
  }
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // the dark part around it

  const chosen = () => new URLSearchParams([...new FormData(form)].filter(([, v]) => v));
  let latest = 0;
  const count = async () => {
    const id = ++latest;
    try {
      const res = await fetch(`/count?${chosen()}`);
      const { total } = await res.json();
      if (id === latest) show.textContent = total === 1 ? 'Show 1 game' : `Show ${total} games`; // ignore answers that arrive late
    } catch { show.textContent = 'Show games'; }
  };
  form.addEventListener('change', count);
  form.querySelector('[data-clear]').addEventListener('click', () => {
    for (const input of form.querySelectorAll('[type=checkbox]')) input.checked = false;
    form.elements.since.value = '';
    count();
  });
  form.addEventListener('submit', (e) => { // leaves empty fields out of the address
    e.preventDefault();
    const query = chosen().toString();
    location.assign(query ? `/games?${query}` : '/games');
  });
  // Going back in the browser can bring back other ticks than the page was drawn with.
  addEventListener('pageshow', (e) => { if (e.persisted) box.close(); });
})();
