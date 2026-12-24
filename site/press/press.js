// The page for people who write about the app: the line that describes it goes to the clipboard.
import '../page.js';

const said = document.querySelector('.done'), ko = () => document.documentElement.lang === 'ko';
for (const b of document.querySelectorAll('.copy')) b.addEventListener('click', async () => {
  const line = b.parentElement.querySelector('p');
  try { await navigator.clipboard.writeText(line.textContent); said.textContent = ko() ? '복사했어요.' : 'Copied.'; } catch {
    getSelection().selectAllChildren(line); said.textContent = ko() ? '글을 골라 두었어요. 직접 복사해 주세요.' : 'The words are selected. Copy them yourself.';
  }
});
document.addEventListener('speak', () => { said.textContent = ''; });
