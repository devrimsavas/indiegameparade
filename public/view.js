// The Grid / List switch, and a sort order that works as soon as it is changed.
(() => {
  const root = document.documentElement;
  for (const box of document.querySelectorAll('[data-view-switch]')) {
    const show = () => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.value === root.dataset.view)); };
    box.hidden = false;
    show();
    box.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      root.dataset.view = button.value;
      try { localStorage.setItem('view', button.value); } catch { /* storage is off */ }
      show();
    });
  }

  const sort = document.querySelector('[data-auto-submit]');
  sort?.addEventListener('change', () => {
    const chosen = [...new FormData(sort)].filter(([k, v]) => v && !(k === 'sort' && v === 'added'));
    location.assign(chosen.length ? `/games?${new URLSearchParams(chosen)}` : '/games');
  });
})();
