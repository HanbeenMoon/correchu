const RAD = Math.PI / 180;
const asinDeg = x => Math.asin(Math.max(-1, Math.min(1, x))) / RAD;

export function quatFromEuler(alphaDeg, betaDeg, gammaDeg) {
  const a = alphaDeg * RAD / 2, b = betaDeg * RAD / 2, g = gammaDeg * RAD / 2;
  const ca = Math.cos(a), sa = Math.sin(a);
  const cb = Math.cos(b), sb = Math.sin(b);
  const cg = Math.cos(g), sg = Math.sin(g);
  // Hamilton product Rz(alpha) Rx(beta) Ry(gamma), device to world.
  return [
    ca * cb * cg - sa * sb * sg,
    ca * sb * cg - sa * cb * sg,
    ca * cb * sg + sa * sb * cg,
    sa * cb * cg + ca * sb * sg,
  ];
}

export function upInDevice([w, x, y, z]) {
  return [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
}

export function yawRight([w0, x0, y0, z0], [w, x, y, z]) {
  // Scalar and world-Z components of q * conjugate(q0) determine the twist.
  const scalar = w * w0 + x * x0 + y * y0 + z * z0;
  const vertical = z * w0 - w * z0 - x * y0 + y * x0;
  // A pure 180° swing has no defined twist. There is no yaw evidence in it.
  if (Math.hypot(scalar, vertical) < 1e-12) return 0;
  return unwrapDeg(0, -2 * Math.atan2(vertical, scalar) / RAD);
}

export function unwrapDeg(prev, next) {
  const delta = (next - prev) % 360;
  return prev + (delta > 180 ? delta - 360 : delta < -180 ? delta + 360 : delta);
}

export function sideTilt(q) {
  return -asinDeg(upInDevice(q)[1]);
}

export function bendAngle(q) {
  return asinDeg(Math.abs(upInDevice(q)[2]));
}

export function backTiltFromBend({ standTilt, bendTilt, bend }) {
  if (bend < 45) return null;
  const b = bend * RAD;
  return asinDeg((Math.sin(bendTilt * RAD) - Math.cos(b) * Math.sin(standTilt * RAD)) / Math.sin(b));
}

function spread(values, mean) {
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

/** rows: [ts, w, x, y, z] in time order. */
export function summarizeBend(rows) {
  if (!rows.length) return { bend: null, tilt: null, sd: null, n: 0 };
  // Two quiet seconds of standing: one sample would carry its noise into every value.
  const early = rows.filter(row => row[0] - rows[0][0] <= 2000).map(row => row.slice(1));
  const upright = Math.min(...early.map(bendAngle));
  const standing = early.filter(q => bendAngle(q) <= upright + 5).map(sideTilt).sort((a, b) => a - b);
  const standTilt = standing[Math.floor(standing.length / 2)];
  const frames = rows.map(row => {
    const q = row.slice(1);
    const bend = bendAngle(q);
    return { bend, tilt: backTiltFromBend({ standTilt, bendTilt: sideTilt(q), bend }) };
  });
  const bend = frames.reduce((peak, frame) => Math.max(peak, frame.bend), 0);
  const values = frames.filter(frame => frame.bend >= bend - 5 && frame.tilt != null)
    .map(frame => frame.tilt);
  const n = values.length;
  if (!n) return { bend, tilt: null, sd: null, n };
  const tilt = values.reduce((sum, v) => sum + v, 0) / n;
  return { bend, tilt, sd: spread(values, tilt), n };
}
