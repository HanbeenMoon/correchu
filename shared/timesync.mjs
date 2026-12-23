// Clock offset between the phone and the server, from request round trips. The reply with the shortest trip wins.
export function createSync({ windowMs = 60_000 } = {}) {
  let latest = -Infinity;
  let samples = [];
  let best;
  return {
    add({ t0, t1, t2, t3 }) {
      if (![t0, t1, t2, t3].every(Number.isFinite) || t3 < t0 || t2 < t1) return;
      const rtt = (t3 - t0) - (t2 - t1);
      if (rtt < 0) return;
      latest = Math.max(latest, t3);
      samples.push({ t3, rtt, offset: ((t1 - t0) + (t2 - t3)) / 2 });
      samples = samples.filter(sample => sample.t3 >= latest - windowMs);
      best = samples.reduce((a, b) => a && a.rtt < b.rtt ? a : b, undefined);
    },
    offset: () => best?.offset ?? 0,
    rtt: () => best?.rtt ?? Infinity,
    uncertainty: () => (best?.rtt ?? Infinity) / 2,
    toServer: t => t + (best?.offset ?? 0),
    size: () => samples.length,
  };
}
