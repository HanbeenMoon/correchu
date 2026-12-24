import { siteOf } from '../shared/source.mjs';
import { forbidden, invalid } from './config.mjs';

export const externalHosts = Object.freeze([
  'youtube.com', 'www.youtube.com', 'youtu.be', 'github.com', 'doi.org', 'pubmed.ncbi.nlm.nih.gov',
  'pmc.ncbi.nlm.nih.gov', 'www.nhs.uk', 'huggingface.co', 'www.apache.org', 'hanbeenmoon.github.io', 'policies.google.com',
]);

/** own: the addresses the person keeps with their movements. Any other site is one of the app's own references or a known home of videos. */
export function externalLink(value, own = []) {
  if (typeof value !== 'string' || value !== value.trim() || /[\x00-\x20\x7f\\]/.test(value)) throw invalid();
  let url;
  try { url = new URL(value); } catch { throw invalid(); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port && !own.includes(value) ||
      !externalHosts.includes(url.hostname) && !siteOf(url.hostname) && !own.includes(value)) throw forbidden();
  return url.href;
}
