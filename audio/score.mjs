// The score and sound design, synthesized sample by sample. No audio files:
// strings, choir, organ, harp, bells, percussion, water, pages, clockwork and
// a convolution "cathedral" reverb built from noise. Cues come from the same
// timeline as the camera.
//   node audio/score.mjs   ->  out/soundtrack.wav
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DURATION, DROPS, HERO_PAGES, ASTROLABES, cameraAt, cameraBasis, mulberry32 } from '../src/choreography.js';

const SR = 48000;
const N = Math.round(DURATION * SR);
const TAU = Math.PI * 2;
const rnd = mulberry32(1234);
const noise = () => rnd() * 2 - 1;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const stereo = () => [new Float32Array(N), new Float32Array(N)];

const dry = stereo();
const send = stereo();      // reverb input

const WINDOWS = [[0, 8], [8, 16], [16, 40], [40, 56], [56, 62]];
let stemName = '';
function mix(bus, gain, wet, auto = null) {
  const [l, r] = bus;
  if (process.env.STEMS) {
    const db = WINDOWS.map(([a, b]) => {
      let e = 0;
      for (let i = a * SR; i < b * SR; i++) { const g = auto ? gain * auto(i / SR) : gain; e += (l[i] * g) ** 2 + (r[i] * g) ** 2; }
      return (10 * Math.log10(e / (2 * (b - a) * SR) + 1e-12)).toFixed(0).padStart(5);
    });
    console.log(stemName.padEnd(12), 'send', String(wet).padEnd(5), db.join(''));
  }
  for (let i = 0; i < N; i++) {
    const g = auto ? gain * auto(i / SR) : gain;
    dry[0][i] += l[i] * g; dry[1][i] += r[i] * g;
    send[0][i] += l[i] * g * wet; send[1][i] += r[i] * g * wet;
  }
}
const panGains = p => { const a = (clamp(p, -1, 1) + 1) * Math.PI / 4; return [Math.cos(a), Math.sin(a)]; };

// piecewise-smooth automation curve
const curve = pts => t => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    if (t <= pts[i + 1][0]) return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * smooth((t - pts[i][0]) / (pts[i + 1][0] - pts[i][0]));
  }
  return pts[pts.length - 1][1];
};

// ---------------------------------------------------------------- filters
function biquad(type, f, q) {
  const s = { b0: 0, b1: 0, b2: 0, a1: 0, a2: 0, z1: 0, z2: 0 };
  s.set = (freq, Q = q) => {
    const w = TAU * clamp(freq, 10, SR * 0.45) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * Q);
    let b0, b1, b2;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; }        // band-pass, unity peak
    const a0 = 1 + al;
    s.b0 = b0 / a0; s.b1 = b1 / a0; s.b2 = b2 / a0; s.a1 = -2 * c / a0; s.a2 = (1 - al) / a0;
  };
  s.run = x => {
    const y = s.b0 * x + s.z1;
    s.z1 = s.b1 * x - s.a1 * y + s.z2;
    s.z2 = s.b2 * x - s.a2 * y;
    return y;
  };
  s.set(f, q);
  return s;
}

const polyBlep = (p, dt) => {
  if (p < dt) { const x = p / dt; return x + x - x * x - 1; }
  if (p > 1 - dt) { const x = (p - 1) / dt; return x * x + x + x + 1; }
  return 0;
};

// --------------------------------------------------------------- the score
// bar = 4 s (60 bpm). [start, end, bass, voicing]
const CHORDS = [
  [0, 4,   38, [50, 57, 64]],                 // D sus2, a held breath
  [4, 8,   38, [55, 59, 66, 73]],             // Gmaj7#11 over D
  [8, 12,  38, [50, 57, 62, 66, 69, 76]],     // D add9: the reveal
  [12, 16, 37, [49, 57, 64, 69, 73]],         // A / C#
  [16, 20, 35, [47, 54, 62, 66, 69, 73]],     // Bm9
  [20, 24, 31, [43, 50, 59, 62, 66, 71]],     // Gmaj7
  [24, 28, 40, [47, 55, 62, 66, 67, 71]],     // Em9
  [28, 32, 42, [50, 57, 62, 66, 69, 74]],     // D / F#
  [32, 36, 31, [43, 50, 59, 66, 69, 74]],     // Gmaj9
  [36, 38, 33, [45, 52, 57, 62, 64, 69]],     // Asus4
  [38, 40, 33, [45, 52, 57, 61, 64, 69]],     // A
  [40, 44, 34, [46, 53, 62, 65, 69, 76]],     // Bbmaj7#11: the dome
  [44, 48, 36, [48, 55, 64, 67, 72, 74]],     // C add9
  [48, 52, 35, [47, 55, 62, 67, 69, 74]],     // G / B
  [52, 54, 34, [46, 58, 62, 65, 69, 74]],     // bVI
  [54, 56, 36, [48, 60, 64, 67, 72, 76]],     // bVII
  [56, 64, 38, [50, 57, 62, 66, 69, 74, 76, 78]], // I: home, in full light
];

const MELODY = [
  [8, 2, 78], [10, 2, 81], [12, 3, 76], [15, 1, 78], [16, 2, 74], [18, 1, 78], [19, 1, 81],
  [20, 3, 83], [23, 1, 81], [24, 2, 79], [26, 1, 78], [27, 1, 76], [28, 2, 78], [30, 1, 81],
  [31, 1, 86], [32, 3, 83], [35, 1, 85], [36, 2, 86], [38, 2, 85], [40, 2, 86], [42, 2, 88],
  [44, 2, 88], [46, 1, 86], [47, 1, 84], [48, 2, 83], [50, 2, 86], [52, 2, 86], [54, 2, 88],
  [56, 7.5, 90],
];

const loud = curve([[0, 0.25], [6, 0.42], [7.5, 0.45], [7.92, 0.2], [8, 0.95], [14, 0.72], [20, 0.62], [28, 0.72], [36, 0.66], [39.4, 0.85],
  [39.92, 0.42], [40, 1.05], [47, 0.78], [50, 0.84], [55.4, 1.12], [55.92, 0.5], [56, 1.32], [60, 1.05], [64, 0.7]]);
const bright = curve([[0, 700], [7, 1200], [8, 3600], [20, 2300], [32, 2800], [40, 4300], [50, 3200], [56, 5600], [64, 2500]]);

// ------------------------------------------------------------ strings pad
function strings() {
  const bus = stereo();
  const detune = [-13, -6, 0, 7, 12];
  for (const [t0, t1, bass, notes] of CHORDS) {
    const all = [bass + 12, ...notes];
    for (const m of all) {
      const attack = t0 === 0 ? 3.5 : [8, 40, 56].includes(t0) ? 0.18 : 0.9;
      const release = 1.7;
      const a = Math.round(t0 * SR), b = Math.min(N, Math.round((t1 + release) * SR));
      for (let ch = 0; ch < 2; ch++) {
        for (let v = 0; v < detune.length; v++) {
          const f = hz(m) * Math.pow(2, (detune[v] + (ch ? 3.5 : -3.5)) / 1200);
          let ph = rnd();
          const vr = 4.6 + rnd() * 1.4, vp = rnd() * TAU;
          const out = bus[ch];
          const g = 0.055 * (m < 48 ? 0.8 : 1) / Math.sqrt(all.length / 6);
          let dt = f / SR;
          for (let i = a; i < b; i++) {
            const t = i / SR;
            if (((i - a) & 63) === 0) dt = f * (1 + 0.0032 * Math.sin(TAU * vr * t + vp)) / SR;
            ph += dt; if (ph >= 1) ph -= 1;
            const env = smooth((t - t0) / attack) * (t > t1 ? Math.pow(1 - clamp((t - t1) / release, 0, 1), 2) : 1);
            out[i] += (2 * ph - 1 - polyBlep(ph, dt)) * env * g;
          }
        }
      }
    }
  }
  for (let ch = 0; ch < 2; ch++) {
    const lp1 = biquad('lp', 800, 0.6), lp2 = biquad('lp', 2400, 0.55), hp = biquad('hp', 90, 0.7), out = bus[ch];
    for (let i = 0; i < N; i++) {
      if ((i & 127) === 0) { const b = bright(i / SR); lp1.set(b); lp2.set(b * 1.8); }
      out[i] = hp.run(lp2.run(lp1.run(out[i])));
    }
  }
  mix(bus, 0.58, 0.55, loud);
}

// ------------------------------------------------------------------ choir
// glottal-like sources through moving vocal-tract formants ("oo" opening to "ah")
function choirPart(notes, gain, vowelCurve, scale) {
  const bus = stereo();
  for (const [t0, dur, m] of notes) {
    const attack = [8, 40, 56].includes(t0) ? 0.3 : 0.55, release = 1.1;
    const a = Math.round(t0 * SR), b = Math.min(N, Math.round((t0 + dur + release) * SR));
    for (let ch = 0; ch < 2; ch++) {
      for (let v = 0; v < 5; v++) {
        const f = hz(m) * Math.pow(2, (rnd() - 0.5) * 22 / 1200);
        let ph = rnd(), drift = 0;
        const vr = 4.8 + rnd() * 1.2, vp = rnd() * TAU, start = rnd() * 0.12;
        const out = bus[ch];
        let dt = f / SR;
        for (let i = a; i < b; i++) {
          const t = i / SR;
          if (((i - a) & 63) === 0) {
            drift = drift * 0.97 + noise() * 0.0006;
            dt = f * (1 + 0.0075 * Math.sin(TAU * vr * t + vp) * smooth((t - t0) / 0.9) + drift) / SR;
          }
          ph += dt; if (ph >= 1) ph -= 1;
          const env = smooth((t - t0 - start) / attack)
            * (t > t0 + dur ? Math.pow(1 - clamp((t - t0 - dur) / release, 0, 1), 2) : 1);
          const saw = 2 * ph - 1 - polyBlep(ph, dt);
          out[i] += (saw + noise() * 0.10) * env * 0.05;     // a little breath
        }
      }
    }
  }
  const OO = [[360, 7], [750, 9], [2500, 14], [3350, 14]], AH = [[740, 7], [1180, 9], [2750, 13], [3600, 13]];
  const AMP_OO = [1, 0.30, 0.07, 0.05], AMP_AH = [1, 0.66, 0.26, 0.17];
  for (let ch = 0; ch < 2; ch++) {
    const src = bus[ch], out = new Float32Array(N);
    const fs_ = OO.map((f, k) => biquad('bp', f[0] * scale, f[1]));
    const amps = [0, 0, 0, 0];
    const body = biquad('lp', 520 * scale, 0.7);
    for (let i = 0; i < N; i++) {
      if ((i & 127) === 0) {
        const v = vowelCurve(i / SR);
        for (let k = 0; k < 4; k++) {
          fs_[k].set((OO[k][0] + (AH[k][0] - OO[k][0]) * v) * scale * (ch ? 1.015 : 0.985), OO[k][1]);
          amps[k] = AMP_OO[k] + (AMP_AH[k] - AMP_OO[k]) * v;
        }
      }
      const x = src[i];
      out[i] = (fs_[0].run(x) * amps[0] + fs_[1].run(x) * amps[1] + fs_[2].run(x) * amps[2] + fs_[3].run(x) * amps[3]) * 3.2
        + body.run(x) * 0.18;
    }
    bus[ch] = out;
  }
  mix(bus, gain, 0.75, loud);
}

function choir() {
  const vowel = curve([[0, 0], [7, 0.1], [8.3, 1], [22, 0.55], [32, 0.8], [39, 0.5], [40.3, 1], [48, 0.7], [56, 1], [64, 0.4]]);
  // sopranos carry the melody from the reveal onwards
  choirPart(MELODY.map(([t, d, m]) => [t, d, m - 12]), 1.55, vowel, 1.12);
  // altos and tenors hold the harmony
  const inner = [];
  for (const [t0, t1, , notes] of CHORDS) {
    if (t0 < 4) continue;
    const pick = notes.filter(n => n >= 55 && n <= 72).slice(0, 4);
    for (const m of pick) inner.push([t0, t1 - t0, m]);
  }
  choirPart(inner, 0.95, vowel, 1.0);
  // basses join for the dome and the climax
  choirPart(CHORDS.filter(c => c[0] >= 40).map(([t0, t1, bass]) => [t0, t1 - t0, bass + 12]), 1.0, vowel, 0.84);
}

// ------------------------------------------------------------------ organ
function organ() {
  const bus = stereo();
  const stops = [[0.5, 0.55], [1, 1], [2, 0.55], [3, 0.24], [4, 0.28], [6, 0.10], [8, 0.08]];
  const note = (t0, t1, m, g) => {
    const a = Math.round(t0 * SR), b = Math.min(N, Math.round((t1 + 1.2) * SR));
    for (let ch = 0; ch < 2; ch++) {
      const out = bus[ch];
      for (const [mult, amp] of stops) {
        const f = hz(m) * mult * (1 + (ch ? 0.0011 : -0.0011) * (mult > 1 ? 1 : 0.4));
        if (f > 9000) continue;
        const w = TAU * f / SR;
        let ph = rnd() * TAU;
        for (let i = a; i < b; i++) {
          const t = i / SR;
          ph += w;
          const env = smooth((t - t0) / 0.35) * (t > t1 ? 1 - smooth((t - t1) / 1.2) : 1);
          out[i] += Math.sin(ph) * amp * env * g;
        }
      }
    }
  };
  for (const [t0, t1, bass, notes] of CHORDS) {
    if (t0 < 8) continue;
    const full = t0 >= 56 ? 1.35 : t0 >= 40 ? 1.0 : t0 < 16 ? 0.75 : 0.42;
    note(t0, t1, bass, 0.060 * full);
    note(t0, t1, bass + 12, 0.034 * full);
    if (t0 >= 40) for (const m of notes.slice(-4)) note(t0, t1, m, 0.016 * full);
  }
  mix(bus, 0.60, 0.5, loud);
}

// sub-bass drone under the opening
function drone() {
  const bus = stereo();
  const env = curve([[0, 0], [3, 1], [7.8, 1], [10, 0.25], [30, 0.12], [40, 0.4], [48, 0.2], [56, 0.55], [64, 0.2]]);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    a += TAU * hz(26) / SR; b += TAU * hz(38) * 1.002 / SR; c += TAU * hz(45) * 0.999 / SR;
    const s = (Math.sin(a) * 0.55 + Math.sin(b) * 0.4 + Math.sin(c) * 0.13 * (0.6 + 0.4 * Math.sin(t * 0.9))) * env(t);
    bus[0][i] = s; bus[1][i] = s;
  }
  mix(bus, 0.085, 0.1);
}

// ------------------------------------------------------- struck and plucked
function pluck(bus, t, m, gain, pan, decay = 0.9968) {
  const f = hz(m), len = SR / f, size = Math.ceil(len) + 4;
  const line = new Float32Array(size);
  let prev = 0;
  for (let i = 0; i < size; i++) { prev = prev * 0.45 + noise() * 0.55; line[i] = prev; }
  const [gl, gr] = panGains(pan);
  const a = Math.round(t * SR), b = Math.min(N, a + Math.round(3.2 * SR));
  let w = 0, last = 0;
  for (let i = a; i < b; i++) {
    const rp = (w - len + size * 2) % size;
    const i0 = Math.floor(rp), fr = rp - i0;
    const y = line[i0] * (1 - fr) + line[(i0 + 1) % size] * fr;
    const filtered = (y * 0.62 + last * 0.38) * decay;
    last = y;
    line[w] = filtered;
    w = (w + 1) % size;
    const fade = i > b - 4800 ? (b - i) / 4800 : 1;
    bus[0][i] += y * gain * gl * fade;
    bus[1][i] += y * gain * gr * fade;
  }
}

function harp() {
  const bus = stereo();
  for (const [t0, t1, , notes] of CHORDS) {
    if (t0 < 16) continue;
    const tones = [...notes, ...notes.map(n => n + 12)].filter(n => n >= 57 && n <= 90).sort((a, b) => a - b);
    const step = t0 >= 48 && t0 < 56 ? 0.25 : 0.5;
    let k = 0;
    for (let t = t0; t < Math.min(t1, 60) - 0.01; t += step, k++) {
      const cycle = tones.length * 2 - 2;
      const idx = k % cycle, i = idx < tones.length ? idx : cycle - idx;
      const accent = k % 4 === 0 ? 1.25 : 1;
      pluck(bus, t + rnd() * 0.012, tones[i], 0.115 * accent * (t0 >= 40 ? 1.2 : 0.85), Math.sin(t * 0.8) * 0.55);
    }
  }
  // glissando into each great arrival
  for (const [end, up] of [[8, true], [40, true], [56, true]]) {
    const scale = [62, 64, 66, 69, 71];
    const all = [];
    for (let o = -1; o < 3; o++) for (const n of scale) all.push(n + 12 * o);
    all.forEach((m, i) => pluck(bus, end - 0.95 + i / all.length * 0.95, m, 0.06 + 0.07 * i / all.length, -0.6 + 1.2 * i / all.length, 0.9975));
  }
  mix(bus, 2.0, 0.6);
}

function partials(bus, t, freq, list, gain, pan, attack = 0.002) {
  const [gl, gr] = panGains(pan);
  const a = Math.round(t * SR);
  for (const [ratio, amp, dec] of list) {
    const f = freq * ratio;
    if (f > 11000) continue;
    const w = TAU * f / SR, b = Math.min(N, a + Math.round(dec * 4.5 * SR));
    let ph = rnd() * TAU, env = 1;
    const k = Math.exp(-1 / (dec * SR));
    for (let i = a; i < b; i++) {
      ph += w; env *= k;
      const v = Math.sin(ph) * env * amp * gain * Math.min(1, (i - a) / (attack * SR));
      bus[0][i] += v * gl; bus[1][i] += v * gr;
    }
  }
}

const CELESTA = [[1, 1, 1.3], [2.0, 0.18, 0.55], [3.99, 0.28, 0.22], [9.2, 0.07, 0.07]];
const BELL = [[0.5, 0.42, 4.2], [1, 1, 3.4], [1.19, 0.55, 2.6], [1.5, 0.34, 2.0], [2.0, 0.62, 1.8], [2.51, 0.22, 1.1], [3.01, 0.16, 0.8], [4.17, 0.1, 0.45]];

function bells() {
  const bus = stereo();
  // the little glass motif of the opening
  const motif = [[1.0, 81], [2.0, 86], [2.75, 88], [4.5, 90], [5.5, 88], [6.25, 83], [7.0, 85]];
  motif.forEach(([t, m], i) => partials(bus, t, hz(m), CELESTA, 0.12, i % 2 ? 0.4 : -0.4, 0.004));
  // sparkle answering the melody
  for (const [t, d, m] of MELODY) {
    if (t < 16 || t > 55) continue;
    partials(bus, t + d * 0.5, hz(m + 12), CELESTA, 0.028, Math.sin(t) * 0.7, 0.004);
  }
  const big = [[8, 62, 0.20], [31, 69, 0.13], [40, 58, 0.23], [48, 59, 0.12], [56, 50, 0.30], [58, 57, 0.16], [60, 62, 0.14]];
  for (const [t, m, g] of big) partials(bus, t, hz(m), BELL, g, t === 31 ? -0.25 : 0, 0.004);
  mix(bus, 0.70, 0.7);
}

// ------------------------------------------------------- drums and swells
function boom(bus, t, gain) {
  const a = Math.round(t * SR), b = Math.min(N, a + 5 * SR);
  let ph = 0, lp = 0, lp2 = 0;
  for (let i = a; i < b; i++) {
    const s = (i - a) / SR;
    ph += TAU * (34 + 52 * Math.exp(-s * 5)) / SR;
    lp += (noise() - lp) * 0.018; lp2 += (lp - lp2) * 0.018;
    const v = (Math.sin(ph) * Math.exp(-s * 1.15) + lp2 * 7 * Math.exp(-s * 6)) * Math.min(1, s / 0.004) * gain;
    bus[0][i] += v; bus[1][i] += v;
  }
}
function timpani(bus, t, m, gain, pan = 0) {
  const f = hz(m);
  partials(bus, t, f, [[1, 1, 0.75], [1.5, 0.45, 0.45], [1.98, 0.3, 0.35], [2.44, 0.16, 0.22]], gain, pan, 0.003);
  const a = Math.round(t * SR), b = Math.min(N, a + Math.round(0.25 * SR));
  let lp = 0;
  for (let i = a; i < b; i++) {
    lp += (noise() - lp) * 0.07;
    const v = lp * gain * 1.8 * Math.exp(-(i - a) / SR * 18);
    bus[0][i] += v; bus[1][i] += v;
  }
}
function cymbal(bus, t, dur, gain, reverse) {
  for (let ch = 0; ch < 2; ch++) {
    const hp = biquad('hp', 4200, 0.7), bp = biquad('bp', 7800, 1.1);
    const a = Math.round((reverse ? t - dur : t) * SR), b = Math.min(N, Math.round((reverse ? t + 0.25 : t + dur) * SR));
    for (let i = Math.max(0, a); i < b; i++) {
      const s = i / SR;
      const env = reverse ? (s < t ? Math.pow((s - t + dur) / dur, 3.2) : Math.exp(-(s - t) * 22)) : Math.exp(-(s - t) / (dur * 0.24));
      const n = noise();
      bus[ch][i] += (hp.run(n) * 0.55 + bp.run(n) * 0.8) * env * gain;
    }
  }
}
function riser(bus, t0, t1, gain) {
  for (let ch = 0; ch < 2; ch++) {
    const bp = biquad('bp', 300, 2.2);
    const a = Math.round(t0 * SR), b = Math.round((t1 + 0.12) * SR);
    for (let i = a; i < b && i < N; i++) {
      const u = clamp((i / SR - t0) / (t1 - t0), 0, 1);
      if (((i - a) & 63) === 0) bp.set(260 * Math.pow(22, u) * (ch ? 1.06 : 0.94), 2.2);
      const fall = i / SR > t1 ? 1 - (i / SR - t1) / 0.12 : 1;
      bus[ch][i] += bp.run(noise()) * u * u * u * gain * fall;
    }
  }
}

function percussion() {
  const bus = stereo(), air = stereo();
  boom(bus, 8.0, 0.52); boom(bus, 40.0, 0.62); boom(bus, 56.0, 0.78);
  boom(bus, 24.0, 0.18); boom(bus, 48.0, 0.22);
  for (const [t, m, g] of [[8, 38, 0.30], [16, 35, 0.13], [24, 40, 0.15], [32, 43, 0.16], [40, 34, 0.34], [44, 36, 0.20], [48, 35, 0.24], [52, 34, 0.26], [54, 36, 0.28], [56, 38, 0.44]])
    timpani(bus, t, m, g);
  // rolls gathering into the arrivals
  for (const [t0, t1, m, g] of [[38.4, 40, 33, 0.13], [53.6, 56, 38, 0.19]]) {
    for (let t = t0, k = 0; t < t1 - 0.04; t += 0.085, k++)
      timpani(bus, t, m, g * (0.15 + 0.85 * Math.pow((t - t0) / (t1 - t0), 2)), k % 2 ? 0.18 : -0.18);
  }
  cymbal(air, 8, 2.6, 0.12, true); cymbal(air, 40, 2.8, 0.13, true); cymbal(air, 56, 3.4, 0.16, true);
  cymbal(air, 8, 3.5, 0.09, false); cymbal(air, 40, 4.0, 0.10, false); cymbal(air, 56, 6.0, 0.14, false);
  riser(air, 5.2, 8, 0.16); riser(air, 37.2, 40, 0.14); riser(air, 52.0, 56, 0.17);
  mix(bus, 0.80, 0.35);
  mix(air, 0.62, 0.65);
}

// ----------------------------------------------------------- horn counterline
function horns() {
  const bus = stereo();
  const line = [[24, 4, 59], [28, 4, 62], [32, 3, 66], [35, 1, 67], [36, 4, 64], [40, 4, 62], [44, 4, 67], [48, 4, 71], [52, 2, 69], [54, 2, 72], [56, 7, 74], [56, 7, 66], [56, 7, 62]];
  for (const [t0, dur, m] of line) {
    const a = Math.round(t0 * SR), b = Math.min(N, Math.round((t0 + dur + 0.8) * SR));
    for (let ch = 0; ch < 2; ch++) {
      const lp = biquad('lp', 400, 0.9);
      const ph = [rnd(), rnd(), rnd()];
      const det = [-7, 0, 8].map(c => hz(m) * Math.pow(2, (c + (ch ? 3 : -3)) / 1200) / SR);
      for (let i = a; i < b; i++) {
        const t = i / SR;
        const env = smooth((t - t0) / 0.4) * (t > t0 + dur ? 1 - smooth((t - t0 - dur) / 0.8) : 1);
        let s = 0;
        for (let v = 0; v < 3; v++) { ph[v] += det[v]; if (ph[v] >= 1) ph[v] -= 1; s += 2 * ph[v] - 1 - polyBlep(ph[v], det[v]); }
        if (((i - a) & 63) === 0) lp.set(260 + hz(m) * (1.2 + 3.4 * env * loud(t)), 0.9);
        bus[ch][i] += lp.run(s) * env * 0.055;
      }
    }
  }
  mix(bus, 0.78, 0.65, loud);
}

// ------------------------------------------------------------ the place itself
const height = t => cameraAt(t).pos[1];

function water() {
  const bus = stereo();
  const near = t => Math.exp(-Math.max(0, height(t) - 2) / 18);
  for (let ch = 0; ch < 2; ch++) {
    // slow laps against stone
    const env = new Float32Array(N);
    for (let t = 0; t < DURATION; t += 0.45 + rnd() * 1.15) {
      const a = Math.round(t * SR), g = 0.25 + rnd() * 0.75, atk = 0.12 + rnd() * 0.25, dec = 0.28 + rnd() * 0.5;
      for (let i = a; i < Math.min(N, a + (atk + dec * 4) * SR); i++) {
        const s = (i - a) / SR;
        env[i] += g * (s < atk ? smooth(s / atk) : Math.exp(-(s - atk) / dec));
      }
    }
    const low = biquad('bp', 420, 0.9), mid = biquad('bp', 1500, 1.4), bed = biquad('lp', 260, 0.7);
    for (let i = 0; i < N; i++) {
      if ((i & 255) === 0) { const e = env[i]; low.set(300 + 260 * e, 0.9); mid.set(1100 + 900 * e, 1.4); }
      const n = noise();
      bus[ch][i] = low.run(n) * env[i] * 0.55 + mid.run(n) * env[i] * env[i] * 0.16 + bed.run(n) * 0.10;
    }
    // little bubbles
    for (let t = 0.3; t < DURATION; t += 0.07 + rnd() * 0.30) {
      const a = Math.round(t * SR), len = Math.round((0.012 + rnd() * 0.04) * SR);
      const f0 = 450 + rnd() * rnd() * 1900, g = 0.03 + rnd() * rnd() * 0.12;
      let ph = 0;
      for (let k = 0; k < len && a + k < N; k++) {
        ph += TAU * f0 * (1 + 0.7 * k / len) / SR;
        bus[ch][a + k] += Math.sin(ph) * g * Math.sin(Math.PI * k / len);
      }
    }
  }
  mix(bus, 0.52, 0.35, t => near(t) * (t < 7.5 ? 1.35 : t < 40 ? 0.8 : 0.7));
}

function drops() {
  const bus = stereo();
  for (const d of DROPS) {
    const [gl, gr] = panGains(d.pan);
    const a = Math.round(d.t * SR), len = Math.round(0.4 * SR);
    const f0 = 620 + rnd() * 900, g = 0.34 * d.s / (1 + d.dist * 0.09);
    let ph = 0, ph2 = 0;
    for (let k = 0; k < len && a + k < N; k++) {
      const s = k / SR;
      const f = f0 * (1 + 0.55 * smooth(s / 0.06));
      ph += TAU * f / SR; ph2 += TAU * f * 2.41 / SR;
      const v = (Math.sin(ph) * Math.exp(-s * 24) + Math.sin(ph2) * 0.25 * Math.exp(-s * 55)) * Math.min(1, s / 0.0015) * g;
      bus[0][a + k] += v * gl; bus[1][a + k] += v * gr;
    }
  }
  mix(bus, 1.2, 1.0);
}

function flutter(bus, t0, dur, gain, panFrom, panTo) {
  const a = Math.max(0, Math.round(t0 * SR)), b = Math.min(N, Math.round((t0 + dur) * SR));
  const bp = biquad('bp', 3000, 0.8), hp = biquad('hp', 900, 0.7);
  let flap = 0, rate = 14 + rnd() * 10, amp = 1;
  for (let i = a; i < b; i++) {
    const u = (i - a) / (b - a);
    flap += rate / SR;
    if (flap >= 1) { flap -= 1; rate = 11 + rnd() * 15; amp = 0.35 + rnd() * 0.65; bp.set(1800 + rnd() * 3800, 0.8); }
    const pulse = (1 - Math.exp(-flap * 45)) * Math.exp(-flap * 6) * amp;   // soft attack: paper, not clicks
    const env = Math.sin(Math.PI * u) ** 2;
    const [gl, gr] = panGains(panFrom + (panTo - panFrom) * u);
    const v = hp.run(bp.run(noise())) * pulse * env * gain;
    bus[0][i] += v * gl; bus[1][i] += v * gr;
  }
}

function pages() {
  const bus = stereo();
  for (const h of HERO_PAGES) {
    const side = clamp(h.off[0] / 2.2, -1, 1);
    flutter(bus, h.t - 0.75, 1.7, 0.50 * h.size, side, -side * 0.7);
  }
  for (let t = 1.5; t < 60; t += 0.7 + rnd() * 1.9) {
    const p = rnd() * 2 - 1;
    flutter(bus, t, 0.35 + rnd() * 0.8, 0.05 + rnd() * 0.09, p, p + (rnd() - 0.5));
  }
  mix(bus, 2.1, 0.6);
}

// bronze hum and slow clockwork, louder and panned by where the astrolabes are
function astrolabes() {
  const bus = stereo(), ticks = stereo();
  const near = [], pan = [];
  for (let k = 0; k <= DURATION * 20; k++) {
    const c = cameraBasis(k / 20);
    let best = 0, p = 0;
    for (const a of ASTROLABES) {
      const d = a.p.map((v, i) => v - c.pos[i]);
      const dist = Math.hypot(...d);
      const g = clamp(1 - (dist - a.r) / (a.r * 2.2 + 30), 0, 1) ** 1.6;
      if (g > best) { best = g; p = (d[0] * c.r[0] + d[2] * c.r[2]) / dist; }
    }
    near.push(best); pan.push(p);
  }
  const at = (arr, t) => arr[Math.min(arr.length - 1, Math.floor(t * 20))];
  const modes = [[98, 1, 0.31], [146.8, 0.6, 0.23], [233.5, 0.42, 0.57], [349.2, 0.28, 0.41], [523.9, 0.14, 0.73]];
  const ph = modes.map(() => 0);
  let sg = 0, sp = 0;
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    sg += (at(near, t) - sg) * 0.0004; sp += (at(pan, t) - sp) * 0.0004;
    let v = 0;
    for (let k = 0; k < modes.length; k++) {
      const [f, a, beat] = modes[k];
      ph[k] += TAU * f / SR;
      v += Math.sin(ph[k] + Math.sin(TAU * beat * t) * 1.2) * a * (0.6 + 0.4 * Math.sin(TAU * beat * 0.5 * t + k));
    }
    const [gl, gr] = panGains(sp * 0.8);
    bus[0][i] = v * sg * gl; bus[1][i] = v * sg * gr;
  }
  let k = 0;
  for (let t = 2; t < 62; t += 0.5, k++) {
    const g = at(near, t);
    if (g < 0.05) continue;
    partials(ticks, t, k % 2 ? 2150 : 2900, [[1, 1, 0.018], [1.53, 0.7, 0.012], [2.37, 0.4, 0.007]], 0.16 * g, at(pan, t) * 0.8, 0.0006);
    if (k % 8 === 0) partials(ticks, t + 0.12, 520, [[1, 1, 0.5], [2.74, 0.5, 0.22], [5.4, 0.25, 0.1]], 0.07 * g, at(pan, t), 0.002);
  }
  mix(bus, 0.11, 0.5);
  mix(ticks, 1.6, 0.9);
}

function air() {
  const bus = stereo();
  const level = t => 0.35 + 0.65 * smooth((height(t) - 8) / 90);
  for (let ch = 0; ch < 2; ch++) {
    const lp = biquad('lp', 500, 0.6), hp = biquad('hp', 130, 0.7), shimmer = biquad('bp', 9000, 5);
    for (let i = 0; i < N; i++) {
      const t = i / SR;
      if ((i & 255) === 0) {
        lp.set(380 + 260 * Math.sin(t * 0.23 + ch * 2) + height(t) * 3, 0.6);
        shimmer.set(8200 + 1500 * Math.sin(t * 0.17 + ch), 5);
      }
      const n = noise();
      bus[ch][i] = hp.run(lp.run(n)) * 0.55 + shimmer.run(n) * 0.045 * (t > 8 ? 1 : 0.2) * (0.6 + 0.4 * Math.sin(t * 0.7 + ch));
    }
  }
  mix(bus, 0.12, 0.3, level);
}

// ------------------------------------------------------- reverb and master
function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(TAU * i / n); sin[i] = Math.sin(TAU * i / n) * (inverse ? 1 : -1); }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, stride = n / len;
    for (let s = 0; s < n; s += len) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * stride], wi = sin[k * stride];
        const i = s + k, j = i + half;
        const xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr;
        re[j] = re[i] - xr; im[j] = im[i] - xi;
        re[i] += xr; im[i] += xi;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

function impulse(ch) {
  const len = Math.round(6.2 * SR), pre = Math.round(0.034 * SR);
  const ir = new Float32Array(len);
  const lowA = biquad('lp', 420, 0.7), midA = biquad('hp', 420, 0.7), midB = biquad('lp', 3200, 0.7), hiA = biquad('hp', 3200, 0.7);
  for (let i = pre; i < len; i++) {
    const s = (i - pre) / SR, n = noise();
    const v = lowA.run(n) * Math.pow(10, -3 * s / 6.4) * 1.15
      + midB.run(midA.run(n)) * Math.pow(10, -3 * s / 5.0)
      + hiA.run(n) * Math.pow(10, -3 * s / 2.1) * 0.6;
    ir[i] = v * smooth(s / 0.07);
  }
  const early = ch ? [[19, 0.7], [31, -0.55], [47, 0.5], [68, -0.38], [91, 0.3]] : [[23, 0.7], [37, -0.55], [53, 0.46], [61, -0.4], [97, 0.3]];
  for (const [ms, g] of early) ir[Math.round(ms * SR / 1000)] += g * 5;
  let e = 0;
  for (const v of ir) e += v * v;
  const k = 1 / Math.sqrt(e);
  for (let i = 0; i < len; i++) ir[i] *= k;
  return ir;
}

function reverb() {
  let size = 1;
  while (size < N + 6.3 * SR) size <<= 1;
  return send.map((x, ch) => {
    const hp = biquad('hp', 130, 0.7);
    const ar = new Float64Array(size), ai = new Float64Array(size), br = new Float64Array(size), bi = new Float64Array(size);
    for (let i = 0; i < N; i++) ar[i] = hp.run(x[i]);
    br.set(impulse(ch));
    fft(ar, ai, false); fft(br, bi, false);
    for (let i = 0; i < size; i++) {
      const r = ar[i] * br[i] - ai[i] * bi[i];
      ai[i] = ar[i] * bi[i] + ai[i] * br[i];
      ar[i] = r;
    }
    fft(ar, ai, true);
    return Float32Array.from(ar.subarray(0, N));
  });
}

function master(wet) {
  const out = stereo();
  for (let ch = 0; ch < 2; ch++) {
    const hp = biquad('hp', 28, 0.7), low = biquad('lp', 190, 0.7), high = biquad('hp', 5500, 0.7), mud = biquad('bp', 250, 0.9);
    for (let i = 0; i < N; i++) {
      const x = hp.run(dry[ch][i] + wet[ch][i] * 0.82);
      // tame the low end a touch, open up the top
      out[ch][i] = x - low.run(x) * 0.18 - mud.run(x) * 0.24 + high.run(x) * 0.34;
    }
  }
  // gentle bus compression
  let env = 0;
  let sum = 0;
  for (let i = 0; i < N; i++) sum += out[0][i] ** 2 + out[1][i] ** 2;
  const rms = Math.sqrt(sum / (2 * N));
  const norm = 0.15 / rms;
  const atk = 1 - Math.exp(-1 / (0.02 * SR)), rel = 1 - Math.exp(-1 / (0.4 * SR));
  const thr = 0.22;
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    const l = out[0][i] * norm, r = out[1][i] * norm;
    const peak = Math.max(Math.abs(l), Math.abs(r));
    env += (peak - env) * (peak > env ? atk : rel);
    const g = env > thr ? Math.pow(env / thr, -0.38) : 1;
    const fade = smooth(t / 1.2) * (1 - smooth((t - 61.6) / 2.35));
    out[0][i] = l * g * fade; out[1][i] = r * g * fade;
  }
  // soft ceiling
  let max = 0;
  for (let ch = 0; ch < 2; ch++) for (let i = 0; i < N; i++) {
    const x = out[ch][i];
    const a = Math.abs(x);
    if (a > 0.6) out[ch][i] = Math.sign(x) * (0.6 + 0.4 * Math.tanh((a - 0.6) / 0.4));
    max = Math.max(max, Math.abs(out[ch][i]));
  }
  const k = Math.pow(10, -1.2 / 20) / max;
  for (let ch = 0; ch < 2; ch++) for (let i = 0; i < N; i++) out[ch][i] *= k;
  return out;
}

function writeWav(file, [l, r]) {
  const data = Buffer.alloc(44 + N * 8);
  data.write('RIFF', 0); data.writeUInt32LE(36 + N * 8, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(3, 20); data.writeUInt16LE(2, 22);
  data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 8, 28); data.writeUInt16LE(8, 32); data.writeUInt16LE(32, 34);
  data.write('data', 36); data.writeUInt32LE(N * 8, 40);
  for (let i = 0; i < N; i++) { data.writeFloatLE(l[i], 44 + i * 8); data.writeFloatLE(r[i], 48 + i * 8); }
  fs.writeFileSync(file, data);
}

const started = Date.now();
const step = (name, fn) => { stemName = name; fn(); console.log(`${((Date.now() - started) / 1000).toFixed(1)}s  ${name}`); };
step('drone', drone);
step('strings', strings);
step('choir', choir);
step('organ', organ);
step('horns', horns);
step('harp', harp);
step('bells', bells);
step('percussion', percussion);
step('water', water);
step('drops', drops);
step('pages', pages);
step('astrolabes', astrolabes);
step('air', air);
let wet;
step('cathedral reverb', () => { wet = reverb(); });
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'out', 'soundtrack.wav');
step('master', () => writeWav(out, master(wet)));
