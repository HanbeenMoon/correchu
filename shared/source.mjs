// Where a person's own exercise video comes from. A linked video is never copied: only its address is kept, and YouTube's own player shows it.
import { BRAND } from './brand.mjs';

/** How the Mac app names itself to YouTube, in the form YouTube asks desktop apps for. It is a name, not a page. */
const APP_NAME = `://${BRAND.bundleId}/`;
export const appReferer = () => `https${APP_NAME}`;
/** The one site whose player other pages may show and steer. Any other address is opened where it lives. */
export const YOUTUBE = Object.freeze({ origin: 'https://www.youtube-nocookie.com', terms: 'https://www.youtube.com/t/terms', privacy: 'https://policies.google.com/privacy' });
const VIDEO = /^[\w-]{11}$/;
const SITES = [['youtube', '유튜브', /(^|\.)(youtube\.com|youtu\.be)$/], ['instagram', '인스타그램', /(^|\.)instagram\.com$/], ['tiktok', '틱톡', /(^|\.)tiktok\.com$/], ['threads', '스레드', /(^|\.)threads\.(net|com)$/], ['facebook', '페이스북', /(^|\.)(facebook\.com|fb\.watch)$/], ['x', 'X', /(^|\.)(x|twitter)\.com$/], ['naver', '네이버', /(^|\.)naver\.(com|me)$/], ['vimeo', '비메오', /(^|\.)vimeo\.com$/]];
/** The site an address belongs to, or ''. */
export const siteOf = (host) => SITES.find(([, , at]) => at.test(host))?.[0] ?? '';
export const siteName = (source) => SITES.find(([id]) => id === (source?.kind === 'youtube' ? 'youtube' : source?.site))?.[1] ?? '';

/** "90", "90s", "1m30s", "1:30" */
function seconds(text) {
  if (!text) return 0;
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(text), clock = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(text), [, h, m, s] = parts ?? clock ?? [];
  const n = Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0); return n < 86_400 ? n : 0;
}

/** What somebody pasted: an address, or a message with one in it. { kind: 'youtube', ref, start, tall? }, { kind: 'link', url, site }, or null when nothing in it can be opened safely. */
export function readLink(text) {
  const found = typeof text === 'string' && text.length < 4000 ? /https?:\/\/[^\s<>"']+/i.exec(text)?.[0] ?? (/^[\w-]+(\.[\w-]+)+\/\S+$/.test(text.trim()) ? `https://${text.trim()}` : null) : null;
  if (!found) return null;
  let url; try { url = new URL(found.replace(/^http:/i, 'https:')); } catch { return null; }
  if (url.username || url.password || url.port || !url.hostname.includes('.')) return null;
  const host = url.hostname.toLowerCase(), path = url.pathname.split('/').filter(Boolean), site = siteOf(host);
  if (site === 'youtube') {
    const ref = host.endsWith('youtu.be') ? path[0] : ['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : path[0] === 'watch' ? url.searchParams.get('v') : null;
    if (VIDEO.test(ref ?? '')) return { kind: 'youtube', ref, start: seconds(url.searchParams.get('t') ?? url.searchParams.get('start')), ...(path[0] === 'shorts' ? { tall: true } : {}) };
  }
  url.hash = ''; for (const key of [...url.searchParams.keys()]) if (/^(utm_|igsh|igshid|fbclid|si$|feature$|share)/.test(key)) url.searchParams.delete(key); // who shared it with whom is nobody's business
  return url.href.length <= 600 ? { kind: 'link', url: url.href, site } : null;
}

/** The page of the video itself, for "see the original". */
export function pageOf(source) {
  if (source?.kind === 'youtube') return `https://www.youtube.com/${source.tall ? 'shorts/' : 'watch?v='}${source.ref}`;
  return source?.kind === 'link' ? source.url : null;
}

/** The address of YouTube's player. inApp: it plays only for a page that says who it is, and the Mac app has no address of its own to give. */
export function playerOf(source, { inApp = false } = {}) {
  if (source?.kind !== 'youtube' || !VIDEO.test(source.ref)) return null;
  return `${YOUTUBE.origin}/embed/${source.ref}?enablejsapi=1&playsinline=1&rel=0&start=${Math.floor(source.start ?? 0)}${inApp ? `&widget_referrer=${encodeURIComponent(appReferer())}` : ''}`;
}

/** Whether an address is that player and nothing else: the Mac app lets no other page of the internet in. */
export function isPlayer(value) {
  let url; try { url = new URL(value); } catch { return false; }
  return url.origin === YOUTUBE.origin && !url.username && !url.password && value.length <= 400 && VIDEO.test(/^\/embed\/([^/]+)$/.exec(url.pathname)?.[1] ?? '');
}

const whole = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
/** { kind: 'file', type, bytes } the video lies beside the book, under the id of its movement. start, end: the part to show, in seconds. rate: how fast. */
export function checkSource(s) {
  if (s === null) return true;
  if (typeof s !== 'object' || Array.isArray(s)) return false;
  if (s.kind === 'file') { if (!/^video\/[\w.+-]{2,40}$/.test(s.type ?? '') || !whole(s.bytes, 1, 4e9)) return false; } else if (s.kind === 'link') {
    if (typeof s.url !== 'string' || s.url.length > 600) return false;
    try { const u = new URL(s.url); if (u.protocol !== 'https:' || u.username || u.password) return false; } catch { return false; }
  } else if (s.kind !== 'youtube' || !VIDEO.test(s.ref ?? '')) return false;
  return whole(s.start ?? 0, 0, 86_400) && (s.end === undefined || s.end === null || (whole(s.end, 0.5, 86_400) && s.end > (s.start ?? 0))) && [undefined, 0.5, 0.75, 1, 1.25].includes(s.rate);
}
