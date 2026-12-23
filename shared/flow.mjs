// Small optical flow: Shi-Tomasi corners and pyramidal Lucas-Kanade against a fixed reference picture.
// Used for two things the pose model cannot give: sub-pixel movement of the chest wall on each side while breathing,
// and whether the camera itself moved between captures. Works on plain Float32Array grey pictures.

/** RGBA bytes to grey 0..255. */
export function toGray(rgba, w, h) {
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
  return { data: g, w, h };
}

function half(img) {
  const w = img.w >> 1, h = img.h >> 1, out = new Float32Array(w * h), s = img.data, W = img.w;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 2 * y * W + 2 * x;
    out[y * w + x] = (s[i] + s[i + 1] + s[i + W] + s[i + W + 1]) / 4;
  }
  return { data: out, w, h };
}

/** 3x3 binomial blur, against sensor noise. */
export function blur(img) {
  const { data: s, w, h } = img, t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    t[i] = (s[x ? i - 1 : i] + 2 * s[i] + s[x < w - 1 ? i + 1 : i]) / 4;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    o[i] = (t[y ? i - w : i] + 2 * t[i] + t[y < h - 1 ? i + w : i]) / 4;
  }
  return { data: o, w, h };
}

export function pyramid(img, levels = 3) {
  const p = [blur(img)];
  while (p.length < levels && Math.min(p.at(-1).w, p.at(-1).h) >= 48) p.push(half(p.at(-1)));
  return p;
}

const at = (img, x, y) => {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * img.w + x0, d = img.data, W = img.w;
  return (1 - fy) * ((1 - fx) * d[i] + fx * d[i + 1]) + fy * ((1 - fx) * d[i + W] + fx * d[i + W + 1]);
};
const inside = (img, x, y, m) => x >= m && y >= m && x < img.w - m - 1 && y < img.h - m - 1;

/** Best trackable points: large smaller eigenvalue of the gradient matrix. mask(x, y) can exclude areas. */
export function pickCorners(img, { max = 30, minDist = 10, win = 4, margin = 14, quality = 0.03, minScore = 12, mask = null } = {}) {
  const { w, h, data: s } = img, cand = [];
  for (let y = margin; y < h - margin; y += 2) for (let x = margin; x < w - margin; x += 2) {
    if (mask && !mask(x, y)) continue;
    let a = 0, b = 0, c = 0;
    for (let v = -win; v <= win; v++) for (let u = -win; u <= win; u++) {
      const i = (y + v) * w + x + u, gx = (s[i + 1] - s[i - 1]) / 2, gy = (s[i + w] - s[i - w]) / 2;
      a += gx * gx; b += gx * gy; c += gy * gy;
    }
    const score = (a + c - Math.sqrt((a - c) ** 2 + 4 * b * b)) / 2 / ((2 * win + 1) ** 2);
    if (score > 0) cand.push([score, x, y]);
  }
  cand.sort((p, q) => q[0] - p[0]);
  const out = [], floor = Math.max(minScore / 10, (cand[0]?.[0] ?? 0) * quality);
  for (const [score, x, y] of cand) {
    if (score < floor || out.length >= max) break;
    if (out.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= minDist ** 2)) out.push({ x, y, score });
  }
  return out;
}

function stats(a) {
  let s = 0, q = 0;
  for (const v of a) s += v;
  const mean = s / a.length;
  for (const v of a) q += (v - mean) ** 2;
  return { mean, sd: Math.sqrt(q / a.length) };
}

/** Follow one point from pyramid A to pyramid B. guess is the displacement expected at full size. */
export function trackPoint(A, B, p, guess = { dx: 0, dy: 0 }, { win = 8, iters = 12, eps = 0.01 } = {}) {
  let dx = guess.dx / 2 ** (A.length - 1), dy = guess.dy / 2 ** (A.length - 1), err = Infinity;
  for (let l = A.length - 1; l >= 0; l--) {
    const a = A[l], b = B[l], px = p.x / 2 ** l, py = p.y / 2 ** l, r = Math.max(3, l ? win - 2 : win);
    if (!inside(a, px, py, r + 1)) { if (l) { dx *= 2; dy *= 2; } continue; }
    const n = 2 * r + 1, I = new Float32Array(n * n), J = new Float32Array(n * n), Gx = new Float32Array(n * n), Gy = new Float32Array(n * n);
    let a11 = 0, a12 = 0, a22 = 0;
    for (let v = -r, k = 0; v <= r; v++) for (let u = -r; u <= r; u++, k++) {
      const x = px + u, y = py + v, gx = (at(a, x + 1, y) - at(a, x - 1, y)) / 2, gy = (at(a, x, y + 1) - at(a, x, y - 1)) / 2;
      I[k] = at(a, x, y); Gx[k] = gx; Gy[k] = gy; a11 += gx * gx; a12 += gx * gy; a22 += gy * gy;
    }
    const det = a11 * a22 - a12 * a12, light = stats(I);
    if (det < 1e-3) return { dx: 0, dy: 0, ok: false, err: Infinity };
    for (let it = 0; it < iters; it++) {
      if (!inside(b, px + dx, py + dy, r + 1)) return { dx: 0, dy: 0, ok: false, err: Infinity };
      // The camera changes its exposure when someone steps in or out, so both patches are brought to the same brightness first.
      let b1 = 0, b2 = 0, e = 0;
      for (let v = -r, k = 0; v <= r; v++) for (let u = -r; u <= r; u++, k++) J[k] = at(b, px + u + dx, py + v + dy);
      const now = stats(J), gain = Math.max(0.5, Math.min(2, light.sd / (now.sd || 1)));
      for (let k = 0; k < J.length; k++) {
        const d = I[k] - light.mean - (J[k] - now.mean) * gain;
        b1 += d * Gx[k]; b2 += d * Gy[k]; e += Math.abs(d);
      }
      err = e / (n * n);
      const sx = (a22 * b1 - a12 * b2) / det, sy = (a11 * b2 - a12 * b1) / det;
      dx += sx; dy += sy;
      if (Math.hypot(sx, sy) < eps) break;
    }
    if (l) { dx *= 2; dy *= 2; }
  }
  return { dx, dy, ok: Number.isFinite(dx + dy) && err < 14, err };
}

const med = (xs) => { const a = [...xs].sort((p, q) => p - q), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

/**
 * Tracks one picture region against its first frame, so small slow movements do not drift.
 * update(gray) -> { dx, dy, n, ok } in pixels of that region. ok is false when too few points survive.
 */
export function createRegionTracker(first, { max = 24, minPoints = 4, corners = {}, ...track } = {}) {
  const ref = pyramid(first), pts = pickCorners(ref[0], { max, ...corners });
  let last = { dx: 0, dy: 0 };
  return {
    points: pts,
    update(gray) {
      if (pts.length < minPoints) return { dx: 0, dy: 0, n: 0, ok: false };
      const cur = pyramid(gray), hits = [];
      for (const p of pts) { const r = trackPoint(ref, cur, p, last, track); if (r.ok) hits.push(r); }
      if (hits.length < minPoints) return { dx: 0, dy: 0, n: hits.length, ok: false };
      const mx = med(hits.map((r) => r.dx)), my = med(hits.map((r) => r.dy));
      // Points on another surface (an arm, a cable) disagree with the rest and are left out.
      const spread = Math.max(0.6, 2.5 * med(hits.map((r) => Math.hypot(r.dx - mx, r.dy - my))));
      const keep = hits.filter((r) => Math.hypot(r.dx - mx, r.dy - my) <= spread);
      last = { dx: med(keep.map((r) => r.dx)), dy: med(keep.map((r) => r.dy)) };
      return { ...last, n: keep.length, ok: keep.length >= minPoints };
    },
  };
}
