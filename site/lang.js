// Runs before the first paint: the saved language, or the browser's.
const saved = (() => { try { return localStorage.getItem('correchu.lang'); } catch { return null; } })();
document.documentElement.lang = /^(ko|en)$/.test(saved ?? '') ? saved : /^ko/i.test(navigator.language) ? 'ko' : 'en';
