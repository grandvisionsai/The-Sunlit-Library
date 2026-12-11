// Fly the camera path in numbers: speeds, and clearance from everything solid.
import { cameraAt, ASTROLABES, STAIRS } from './src/choreography.js';
const worst = {};
const note = (k, d, t) => { if (!(k in worst) || d < worst[k].d) worst[k] = { d, t }; };
let prev = null;
const speeds = [];
for (let t = 0; t <= 64.0001; t += 1 / 30) {
  const p = cameraAt(t).pos;
  for (const x of [-21, 21]) for (let k = 0; k < 8; k++)
    if (p[1] < 52) note('column', Math.hypot(p[0] - x, p[2] - (-14 - 24 * k)) - 2.6, t);
  for (const [i, s] of STAIRS.entries())
    if (p[1] < s.h + 5) note('stair' + i, Math.hypot(p[0] - s.x, p[2] - s.z) - s.r - 1, t);
  ASTROLABES.forEach((a, i) => note('astrolabe' + i, Math.hypot(...p.map((v, j) => v - a.p[j])) - a.r * 1.12, t));
  for (const [z, y] of [[-74, 82], [-146, 63], [-188, 138], [-34, 164]])
    note('bridge', Math.hypot(p[2] - z, p[1] - y) - 3, t);
  note('wall', 40 - 1.6 - Math.abs(p[0]) + (p[2] < -208 ? 60 : 0), t);
  note('water', p[1], t);
  if (prev) speeds.push([t, Math.hypot(...p.map((v, j) => v - prev[j])) * 30]);
  prev = p;
}
for (const [k, v] of Object.entries(worst)) console.log(k.padEnd(11), 'min clearance', v.d.toFixed(2), 'm at t =', v.t.toFixed(1));
const bins = [];
for (let s = 0; s < 64; s += 4) {
  const v = speeds.filter(([t]) => t >= s && t < s + 4).map(x => x[1]);
  bins.push(`${s}-${s + 4}s: ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}`);
}
console.log('speed m/s ->', bins.join(' | '));
