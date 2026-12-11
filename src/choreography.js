// Shared timeline: the picture (browser) and the score (Node) both read from here,
// so every swell, drip and page flutter lands on the same frame it is seen.

export const FPS = 30;
export const DURATION = 64;

const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
export const SUN_DIR = norm([0.14, 0.92, -0.36]);

export const ROTUNDA = { x: 0, z: -300, r: 100, tiers: 14, drumY: 280, domeY: 312, oculus: 34 * Math.PI / 180 };
export const NAVE = { halfW: 40, z0: 8, z1: -208, tiers: 20 };
export const TIER_H = 20;
export const BAY_W = 12;

export const ASTROLABES = [
  { p: [-3, 33, -108], r: 13, seed: 1 },
  { p: [8, 74, -306], r: 42, seed: 2 },
  { p: [12, 214, -306], r: 27, seed: 3 },
  { p: [-46, 168, -322], r: 15, seed: 4 },
  { p: [44, 138, -272], r: 11, seed: 5 },
];

export const STAIRS = [
  { x: -13.5, z: -56, r: 5.2, h: 74, dir: 1, phase: 0.6 },
  { x: 14.5, z: -132, r: 6.0, h: 118, dir: -1, phase: 2.2 },
  { x: -62, z: -318, r: 7.2, h: 190, dir: 1, phase: 1.1 },
  { x: 60, z: -338, r: 7.2, h: 232, dir: -1, phase: 4.0 },
  { x: 22, z: -378, r: 6.2, h: 150, dir: 1, phase: 5.0 },
  { x: -34, z: -372, r: 5.6, h: 112, dir: -1, phase: 3.0 },
];

export const CUES = {
  reveal: 8.0,      // through the portal
  theme: 16.0,
  lift: 24.0,
  astrolabe: 31.0,  // passing beneath the first astrolabe
  rotunda: 40.0,    // the dome is revealed
  ascent: 48.0,
  climax: 56.0,
  end: 64.0,
};

export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// time, position, look target, vertical fov, roll
const KEYS = [
  [0.0,  [0.0, 1.15, 56],    [0.0, 0.0, 47],     50, 0.0],
  [3.0,  [0.15, 1.45, 46],   [0.0, 2.2, 22],     52, 0.0],
  [6.0,  [0.0, 2.2, 29],     [0.0, 8.5, 0],      57, 0.0],
  [8.6,  [0.0, 2.9, 9.5],    [0.0, 11, -30],     63, 0.0],
  [12.0, [0.4, 3.6, -9],     [0.0, 31, -62],     70, 0.0],
  [16.0, [2.6, 4.1, -29],    [-7, 25, -80],      67, -0.02],
  [20.0, [3.6, 4.4, -48],    [-12, 16, -82],     63, -0.035],
  [24.0, [1.0, 4.6, -66],    [7, 21, -122],      62, 0.02],
  [28.0, [-1.8, 4.8, -82],   [-3, 24, -106],     66, 0.02],
  [31.0, [-2.6, 5.0, -95],   [-3, 39, -111],     73, 0.0],
  [34.5, [-1.2, 5.0, -117],  [2, 20, -180],      67, 0.0],
  [38.5, [0.0, 4.8, -154],   [0.0, 20, -250],    62, 0.0],
  [43.0, [0.0, 7.0, -203],   [3, 52, -300],      70, 0.0],
  [48.0, [-8, 25, -231],     [8, 72, -306],      70, -0.04],
  [53.0, [-21, 66, -240],    [10, 132, -308],    72, -0.015],
  [57.0, [-24, 106, -238],   [6, 240, -318],     76, 0.08],
  [61.0, [-21, 133, -236],   [5, 338, -314],     79, 0.2],
  [64.0, [-19, 143, -236],   [4, 354, -312],     79, 0.29],
];

function hermite(values, i, u, h) {
  const n = KEYS.length;
  const slope = k => {
    const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
    const s = (values(b) - values(a)) / (KEYS[b][0] - KEYS[a][0]);
    return (k === 0 || k === n - 1) ? s * 0.6 : s;
  };
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * values(i)
    + (u3 - 2 * u2 + u) * h * slope(i)
    + (-2 * u3 + 3 * u2) * values(i + 1)
    + (u3 - u2) * h * slope(i + 1);
}

function rawCamera(t) {
  const n = KEYS.length;
  t = Math.min(Math.max(t, 0), KEYS[n - 1][0]);
  let i = 0;
  while (i < n - 2 && t > KEYS[i + 1][0]) i++;
  const h = KEYS[i + 1][0] - KEYS[i][0];
  const u = (t - KEYS[i][0]) / h;
  const pos = [0, 1, 2].map(c => hermite(k => KEYS[k][1][c], i, u, h));
  const target = [0, 1, 2].map(c => hermite(k => KEYS[k][2][c], i, u, h));
  const fov = hermite(k => KEYS[k][3], i, u, h);
  const roll = hermite(k => KEYS[k][4], i, u, h);
  return { pos, target, fov, roll };
}

export function cameraAt(t) {
  const c = rawCamera(t);
  // a slow floating "breath" so the point of view feels alive
  c.pos[0] += 0.07 * Math.sin(t * 0.73 + 1.0) + 0.025 * Math.sin(t * 1.9);
  c.pos[1] += 0.055 * Math.sin(t * 1.35) + 0.018 * Math.sin(t * 2.7 + 2.0);
  c.target[0] += 0.14 * Math.sin(t * 0.51);
  c.target[1] += 0.11 * Math.sin(t * 0.67 + 1.0);
  return c;
}

export function cameraBasis(t) {
  const c = cameraAt(t);
  const f = norm([c.target[0] - c.pos[0], c.target[1] - c.pos[1], c.target[2] - c.pos[2]]);
  const r = norm([-f[2], 0, f[0]]);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { ...c, f, r, u };
}

// Pages that sweep past the lens at scripted moments (and are heard doing it).
export const HERO_PAGES = [
  { t: 4.4,  off: [1.15, 0.25, 3.4], vel: [-0.55, 0.14, -0.15], size: 0.55 },
  { t: 11.0, off: [-2.3, 1.1, 4.6],  vel: [0.95, -0.18, 0.0],   size: 0.75 },
  { t: 18.6, off: [2.1, -0.5, 4.2],  vel: [-0.75, 0.36, 0.1],   size: 0.62 },
  { t: 26.2, off: [-1.7, 0.6, 3.6],  vel: [0.65, 0.16, -0.25],  size: 0.55 },
  { t: 36.4, off: [1.9, 1.4, 5.0],   vel: [-0.85, -0.12, 0.2],  size: 0.75 },
  { t: 45.6, off: [-2.2, -0.7, 4.6], vel: [0.55, 0.62, 0.0],    size: 0.7 },
  { t: 52.4, off: [2.6, 0.9, 6.0],   vel: [-0.9, 0.5, 0.1],     size: 0.9 },
];

export function heroPageMotion(h) {
  const c = cameraBasis(h.t);
  const a = cameraAt(h.t - 0.25), b = cameraAt(h.t + 0.25);
  const camVel = [0, 1, 2].map(i => (b.pos[i] - a.pos[i]) / 0.5);
  const toWorld = v => [0, 1, 2].map(i => c.r[i] * v[0] + c.u[i] * v[1] + c.f[i] * v[2]);
  const off = toWorld(h.off), vel = toWorld(h.vel);
  return {
    p0: [0, 1, 2].map(i => c.pos[i] + off[i]),
    v: [0, 1, 2].map(i => camVel[i] * 0.62 + vel[i]),
    pan: Math.max(-1, Math.min(1, h.off[0] / 2.2)),
  };
}

// Water drops: a ripple ring on screen and a pluck in the sound.
export const DROPS = (() => {
  const r = mulberry32(77);
  const list = [];
  let t = 0.5;
  while (t < 41) {
    const c = cameraBasis(t + 1.1);
    const dist = 4 + r() * 13;
    const side = (r() - 0.5) * 11;
    list.push({
      t,
      x: c.pos[0] + c.f[0] * dist + c.r[0] * side,
      z: c.pos[2] + c.f[2] * dist + c.r[2] * side,
      s: 0.45 + r() * 0.75,
      pan: Math.max(-1, Math.min(1, side / 5.5)),
      dist,
    });
    t += 0.55 + r() * 1.35;
  }
  return list;
})();

const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

function curve(t, pts) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    if (t <= pts[i + 1][0]) {
      const u = smooth((t - pts[i][0]) / (pts[i + 1][0] - pts[i][0]));
      return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u;
    }
  }
  return pts[pts.length - 1][1];
}

export const exposureAt = t => curve(t, [
  [0, 1.22], [5.5, 1.25], [8.4, 1.38], [11.8, 1.06], [39, 1.04], [42.5, 1.12], [47, 0.98],
  [55, 0.94], [58.5, 0.96], [62, 1.25], [64, 1.4],
]);

export const fadeAt = t => ({
  black: Math.max(1 - smooth(t / 2.4), smooth((t - 62.6) / 1.35)),
  white: smooth((t - 60.9) / 1.9) * 0.55,
});
