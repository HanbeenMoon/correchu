import { chmodSync, closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { createPrivateKey, randomBytes, X509Certificate } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { createSelfSignedCertificate, HashAlgorithm, NamedCurveAlgorithm, SignatureAlgorithm } from 'werift';

export const randomId = (size = 16) => randomBytes(size).toString('base64url');
const ice = size => randomId(size).replaceAll('-', '+').replaceAll('_', '/');

/** One damaged file must not keep the whole app from starting: it is put aside, and the phone is connected again. */
export function readPrivate(file, fallback, valid) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
    chmodSync(file, 0o600);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return fallback;
  }
  try {
    const value = JSON.parse(text);
    if (valid(value)) return value;
  } catch {}
  renameSync(file, file + '.damaged');
  return fallback;
}

export function writePrivate(file, value) {
  const stage = file + '.' + randomId(8);
  try {
    const fd = openSync(stage, 'wx', 0o600);
    try {
      writeFileSync(fd, JSON.stringify(value));
      fsyncSync(fd);
    } finally { closeSync(fd); }
    renameSync(stage, file);
  } finally {
    try { unlinkSync(stage); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

const usable = ({ certPem, keyPem, signatureHash, ufrag, pwd }) => [certPem, keyPem, ufrag, pwd].every(text => typeof text === 'string' && text)
  && signatureHash !== null && typeof signatureHash === 'object' && createPrivateKey(keyPem) && Boolean(new X509Certificate(certPem));

export async function loadIdentity(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'phone-identity.json');
  let identity = readPrivate(file, null, usable);
  if (!identity) {
    const cert = await createSelfSignedCertificate(
      { signature: SignatureAlgorithm.ecdsa_3, hash: HashAlgorithm.sha256_4 },
      NamedCurveAlgorithm.secp256r1_23,
    );
    identity = { ...cert, ufrag: ice(6), pwd: ice(18) };
    writePrivate(file, identity);
  }
  const fp = new X509Certificate(identity.certPem).fingerprint256.replaceAll(':', '');
  return { ...identity, fp: Buffer.from(fp, 'hex').toString('base64url') };
}

/** An address nobody outside the same network can have. Kept in step with phone/connection.mjs. */
export const isPrivate = address => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address) || /^f[cd]/i.test(address);

export function lanAddresses() {
  const addresses = new Set();
  for (const [name, list] of Object.entries(networkInterfaces())) {
    if (/^(docker|br-|veth|tailscale|utun|awdl|llw)/.test(name)) continue;
    for (const row of list) {
      if (!row.internal && !/^fe[89ab]/i.test(row.address) && !row.address.includes('%')) addresses.add(row.address);
    }
  }
  return [...addresses].sort((a, b) => Number(a.includes(':')) - Number(b.includes(':')) || a.localeCompare(b)).slice(0, 12);
}
