import { forbidden, invalid } from './config.mjs';

export const externalHosts = Object.freeze([
  'youtube.com', 'www.youtube.com', 'youtu.be', 'github.com', 'doi.org', 'pubmed.ncbi.nlm.nih.gov',
  'pmc.ncbi.nlm.nih.gov', 'www.nhs.uk', 'huggingface.co', 'www.apache.org', 'hanbeenmoon.github.io',
]);

export function externalLink(value) {
  if (typeof value !== 'string' || value !== value.trim() || /[\x00-\x20\x7f\\]/.test(value)) throw invalid();
  let url;
  try { url = new URL(value); } catch { throw invalid(); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !externalHosts.includes(url.hostname)) throw forbidden();
  return url.href;
}
