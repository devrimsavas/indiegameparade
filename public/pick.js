// "Pick random" swaps the row of games for a new one. Without JavaScript the button opens the page with random games.
(() => {
  const button = document.querySelector('[data-pick]');
  button?.addEventListener('click', async (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const row = document.querySelector('.picks');
    const seen = [...row.children].map((game) => game.dataset.id).join('.');
    row.dataset.leaving = '';
    try {
      const [res] = await Promise.all([fetch(`/pick?seen=${seen}`), new Promise((done) => { setTimeout(done, 180); })]);
      if (!res.ok) throw new Error();
      const next = new DOMParser().parseFromString(await res.text(), 'text/html').querySelector('.picks');
      await Promise.allSettled([...next.querySelectorAll('img')].map((img) => img.decode())); // no empty boxes
      next.dataset.arriving = '';
      row.replaceWith(next);
    } catch { location.assign(button.href); }
  });
})();
