// Writes CHANGELOG.md and site/changes/index.html out of docs/changes.mjs:  node docs/make-changes.mjs
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import changes from './changes.mjs';

const day = (date, lang) => new Date(`${date}T00:00:00Z`).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-GB', { dateStyle: 'long', timeZone: 'UTC' });
const both = (ko, en) => `<span lang="ko">${ko}</span><span lang="en">${en}</span>`;

const markdown = ['# 지난 변화', '', '[English](#what-changed)', '', ...['ko', 'en'].flatMap((lang) => [
  ...(lang === 'en' ? ['# What changed', ''] : []),
  ...changes.flatMap((c) => [`## ${c.version}: ${c[lang].title}`, '', day(c.date, lang), '', ...c[lang].text.map((s) => `- ${s}`), '']),
])].join('\n');

/** The picture in both languages, and in both looks when there are two. */
const picture = ({ src, w, h, looks, ...alt }) => ['ko', 'en'].map((lang) => {
  const name = `../${src}${lang === 'en' ? '-en' : ''}`, dark = looks && `<source srcset="${name}-dark.webp" media="(prefers-color-scheme: dark)">`;
  return `<picture class="${looks ? 'screen' : 'card'}" lang="${lang}">${dark || ''}<img src="${name}${looks ? '-light.webp' : '.jpg'}" width="${w}" height="${h}" alt="${alt[lang]}" loading="lazy" decoding="async"></picture>`;
}).join('');

// The frame is the one of site/press/index.html.
const page = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title data-ko="코렉추, 지난 변화" data-en="Correchu, what changed">코렉추 Correchu, 지난 변화</title>
<meta name="description" content="코렉추로 무엇을 더 할 수 있게 됐는지 버전마다 적었어요. What each version of Correchu lets you do.">
<meta name="theme-color" content="#e9ecea" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#121517" media="(prefers-color-scheme: dark)">
<meta name="referrer" content="no-referrer">
<meta property="og:type" content="website">
<meta property="og:title" content="코렉추, 지난 변화">
<meta property="og:description" content="코렉추로 무엇을 더 할 수 있게 됐는지 버전마다 적었어요. What each version of Correchu lets you do.">
<meta property="og:url" content="https://hanbeenmoon.github.io/correchu/changes/">
<meta property="og:image" content="https://hanbeenmoon.github.io/correchu/share.png">
<meta name="twitter:card" content="summary_large_image">
<!-- account -->
<link rel="canonical" href="https://hanbeenmoon.github.io/correchu/changes/">
<link rel="icon" href="../icon.svg" type="image/svg+xml">
<link rel="preload" href="../vendor/fonts/PretendardVariable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="../web/css/tokens.css">
<link rel="stylesheet" href="../site.css">
<script src="../lang.js"></script>
<script type="module" src="../page.js"></script>
</head>
<body class="sheet">
<a class="skip" href="#top">${both('본문으로', 'Skip to content')}</a>
<header class="bar" data-solid data-get>
  <a class="brand" href="../">${both('코렉추', 'Correchu')}</a>
  <nav aria-label="Correchu"><span class="langs"><button type="button" data-lang="ko" lang="ko">한국어</button><button type="button" data-lang="en" lang="en">English</button></span></nav>
</header>
<main id="top">
  <h1>${both('지난 변화', 'What changed')}</h1>
${changes.map((c) => `  <article class="part">
    <div><p class="number">${c.version}</p><time datetime="${c.date}">${both(day(c.date, 'ko'), day(c.date, 'en'))}</time></div>
    <div><h2>${both(c.ko.title, c.en.title)}</h2>
${['ko', 'en'].map((lang) => `      <ul class="news" lang="${lang}">${c[lang].text.map((s) => `<li>${s}</li>`).join('')}</ul>`).join('\n')}${c.picture ? `\n      ${picture(c.picture)}` : ''}
    </div>
  </article>`).join('\n')}
</main>
<footer>
  <ul class="links"><li><a href="../">${both('코렉추 홈페이지', 'Correchu home page')}</a></li><li><a href="../phone/">${both('웹앱 시작하기', 'Start the web app')}</a></li><li><a href="https://github.com/HanbeenMoon/correchu/releases">${both('모든 버전', 'All releases')}</a></li><li><a href="../press/">${both('소개 자료', 'Press kit')}</a></li></ul>
  <!-- accounts -->
</footer>
</body>
</html>
`;

/** Every file made here, with what has to stand in it. */
export const made = new Map([[new URL('../CHANGELOG.md', import.meta.url), markdown], [new URL('../site/changes/index.html', import.meta.url), page]]);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const [file, text] of made) await writeFile(file, text);
