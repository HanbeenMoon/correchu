// What every page of the site does: it shows one of its two languages, and the next page opens in the same.
const root = document.documentElement, $$ = (s) => document.querySelectorAll(s), name = document.querySelector('title');
root.classList.add('js');
function speak(lang) {
  root.lang = lang; document.title = name.dataset[lang];
  for (const b of $$('.langs button')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
  for (const i of $$('img[data-alt-en]')) { i.dataset.altKo ??= i.alt; i.alt = lang === 'ko' ? i.dataset.altKo : i.dataset.altEn; }
}
for (const b of $$('.langs button')) b.addEventListener('click', () => {
  speak(b.dataset.lang);
  try { localStorage.setItem('correchu.lang', b.dataset.lang); } catch { /* private window: the choice lasts for this page */ }
  if (!b.offsetWidth) document.querySelector('.langs [aria-pressed=false]').focus(); // a phone shows only the other language, and the focus must not vanish with the button
  document.dispatchEvent(new Event('speak'));
});
speak(root.lang);
