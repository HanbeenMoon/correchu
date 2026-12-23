// Synthetic face landmarks with a known jaw position. Ground truth for the jaw tests.
/** A simple 3-D face in millimetres, rotated by yaw and roll, then projected, place pixels beside the middle. x + is the person's right. */
export function face({ dev = 0, gap = 0, openDev = 0, mouthTilt = 0, yaw = 0, roll = 0, flip = false, place = 0 } = {}) {
  const pts = new Array(478).fill(null).map(() => [0, 0, 0]);
  const pair = (r, l, x, y, z) => { pts[r] = [x, y, z]; pts[l] = [-x, y, z]; };
  pair(33, 263, 45, 0, 20); pair(133, 362, 17, 0, 12); pair(159, 386, 31, -5, 10); pair(145, 374, 31, 5, 11);
  pair(70, 300, 52, -22, 20); pair(105, 334, 33, -28, 8); pair(107, 336, 12, -25, 4); pair(129, 358, 17, 42, 6);
  pts[168] = [0, -2, 0];
  const j = dev + openDev, drop = gap * 0.9;
  for (const [i, y, z] of [[152, 118, 10], [175, 112, 4], [199, 106, 2], [200, 100, 2]]) pts[i] = [j, y + drop, z];
  pts[13] = [0, 72, 2]; pts[14] = [j * 0.5, 72 + gap, 3];
  const mt = Math.tan((mouthTilt * Math.PI) / 180) * 25; pts[61] = [25, 73 + mt, 8]; pts[291] = [-25, 73 - mt, 8];
  pts[468] = [31, 0, 9]; pts[473] = [-31, 0, 9];
  pts[469] = [31 + 5.85, 0, 9]; pts[471] = [31 - 5.85, 0, 9]; pts[474] = [-31 + 5.85, 0, 9]; pts[476] = [-31 - 5.85, 0, 9];
  const cy = Math.cos((yaw * Math.PI) / 180), sy = Math.sin((yaw * Math.PI) / 180), cr = Math.cos((roll * Math.PI) / 180), sr = Math.sin((roll * Math.PI) / 180);
  const w = 1920, h = 1080, k = 4;
  let lm = pts.map(([X, Y, Z]) => {
    // Camera view: the person's right is image left. z grows away from the camera.
    const x1 = cy * -X + sy * Z, z1 = -sy * -X + cy * Z, x2 = cr * x1 - sr * Y, y2 = sr * x1 + cr * Y;
    return { x: (960 + place + k * x2) / w, y: (400 + k * y2) / h, z: (k * z1) / w };
  });
  if (flip) {
    const swap = new Map([[33, 263], [133, 362], [159, 386], [145, 374], [70, 300], [105, 334], [107, 336], [129, 358], [61, 291], [468, 473], [469, 476], [471, 474]].flatMap(([a, b]) => [[a, b], [b, a]]));
    const m = lm.map((p) => ({ ...p, x: 1 - p.x }));
    lm = m.map((p, i) => m[swap.get(i) ?? i]);
  }
  return { lm, w, h };
}
/** The rotation part of the model's face matrix for a head turned by yaw degrees, + towards the person's right. */
export const turned = (yaw) => { const c = Math.cos((yaw * Math.PI) / 180), s = Math.sin((yaw * Math.PI) / 180); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, -50, 1]; };
