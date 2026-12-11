// The only texture in the film: tileable noise, computed at start-up.
import * as THREE from 'three';
import { mulberry32 } from './choreography.js';

export function noiseTexture(size = 512) {
  const lattice = (period, seed) => {
    const r = mulberry32(seed);
    const v = new Float32Array(period * period);
    for (let i = 0; i < v.length; i++) v[i] = r();
    return v;
  };
  const channel = (base, octaves, gain, seed) => {
    const out = new Float32Array(size * size);
    let amp = 1, total = 0, period = base;
    for (let o = 0; o < octaves; o++) {
      const g = lattice(period, seed + o * 31);
      for (let y = 0; y < size; y++) {
        const fy = y / size * period, y0 = Math.floor(fy), ty = fy - y0;
        const sy = ty * ty * (3 - 2 * ty);
        const r0 = (y0 % period) * period, r1 = ((y0 + 1) % period) * period;
        for (let x = 0; x < size; x++) {
          const fx = x / size * period, x0 = Math.floor(fx), tx = fx - x0;
          const sx = tx * tx * (3 - 2 * tx);
          const a = x0 % period, b = (x0 + 1) % period;
          const top = g[r0 + a] + (g[r0 + b] - g[r0 + a]) * sx;
          const bot = g[r1 + a] + (g[r1 + b] - g[r1 + a]) * sx;
          out[y * size + x] += amp * (top + (bot - top) * sy);
        }
      }
      total += amp;
      amp *= gain;
      period *= 2;
    }
    for (let i = 0; i < out.length; i++) out[i] /= total;
    return out;
  };
  const chans = [
    channel(6, 6, 0.55, 1), channel(5, 6, 0.55, 500), channel(16, 4, 0.5, 900), channel(64, 2, 0.6, 1300),
  ];
  const data = new Uint8Array(size * size * 4);
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < size * size; i++) data[i * 4 + c] = Math.max(0, Math.min(255, chans[c][i] * 255));
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
