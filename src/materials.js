// One procedural "uber" surface shader for all solid geometry. The per-vertex
// attribute `mid` picks the material; nothing is loaded from disk.
import * as THREE from 'three';
import { COMMON, ENV } from './glsl.js';

export const M = {
  MARBLE: 0, GOLD: 1, BOOKS: 2, WOOD: 3, LAMP: 4, GLASS: 5, FLOOR: 6, LAPIS: 7,
  ROSE: 8, ENGRAVED: 9, GLOBE: 10, COFFER: 11, DOME: 12, PAGEGLOW: 13, STEP: 14, BAYLAMP: 15, SOFFIT: 16,
};

const VERT = /* glsl */`
in float mid;
in float ao;
out vec3 vW;
out vec3 vN;
out vec3 vL;
out vec3 vTan;
out vec3 vAxis;
out vec2 vUv;
flat out int vMat;
out float vAO;
flat out float vSeed;
void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = modelMatrix * instanceMatrix;
  #endif
  vec4 w = m * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(m) * normal);
  vTan = normalize(mat3(m) * vec3(1.0, 0.0, 0.0));
  vAxis = normalize(mat3(m) * vec3(0.0, 0.0, 1.0));
  vL = position;
  vUv = uv;
  vMat = int(mid + 0.5);
  vAO = ao;
  vSeed = fract(sin(dot(floor(m[3].xyz * 4.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */`
precision highp float;
${COMMON}
${ENV}
in vec3 vW;
in vec3 vN;
in vec3 vL;
in vec3 vTan;
in vec3 vAxis;
in vec2 vUv;
flat in int vMat;
in float vAO;
flat in float vSeed;
out vec4 fragColor;

struct Surf { vec3 albedo; vec3 f0; vec3 emit; float rough; float metal; float ao; vec3 N; };

vec3 marble(vec3 P, vec3 base, vec3 vein, float scale) {
  vec2 uv = vec2(P.x + P.z * 0.73, P.y + P.z * 0.31 - P.x * 0.13) * scale;
  float w = texture(uNoise, uv * 0.043).r;
  float w2 = texture(uNoise, uv * 0.117 + 0.37).g;
  float fade = clamp(1.35 - length(fwidth(uv)) * 1.6, 0.0, 1.0);
  float v1 = 1.0 - abs(sin((uv.x * 0.31 + uv.y * 0.17 + w * 7.0 + w2 * 2.4) * 2.0));
  float v2 = 1.0 - abs(sin((uv.x * 0.11 - uv.y * 0.43 + w2 * 9.0) * 3.1));
  float cloud = texture(uNoise, uv * 0.029 + 0.7).g;
  vec3 c = base * (0.80 + 0.40 * cloud);
  c = mix(c, vein, pow(v1, 12.0) * 0.7 * fade);
  c = mix(c, vein * 1.3, pow(v2, 28.0) * 0.55 * fade);
  return c;
}

Surf base(vec3 N) {
  Surf s;
  s.albedo = vec3(0.7); s.f0 = vec3(0.04); s.emit = vec3(0.0);
  s.rough = 0.3; s.metal = 0.0; s.ao = 1.0; s.N = N;
  return s;
}

void gold(inout Surf s, vec3 P) {
  float n = texture(uNoise, vec2(P.x + P.z * 0.6, P.y - P.z * 0.4) * 0.09).g;
  s.albedo = vec3(0.0);
  s.f0 = vec3(1.0, 0.70, 0.30) * (0.82 + 0.3 * n);
  s.metal = 1.0;
  s.rough = 0.17 + 0.22 * n;
}

// ---------------------------------------------------------------- bookshelves
const float ROW_H = 2.1875;
const float CELL = 0.34;
const float DEPTH = 0.9;
const float BOARD = 0.15;

vec3 leather(float k) {
  int i = int(k * 8.0) % 8;
  if (i == 0) return vec3(0.25, 0.030, 0.028);
  if (i == 1) return vec3(0.030, 0.125, 0.070);
  if (i == 2) return vec3(0.025, 0.060, 0.190);
  if (i == 3) return vec3(0.42, 0.215, 0.080);
  if (i == 4) return vec3(0.62, 0.50, 0.30);
  if (i == 5) return vec3(0.17, 0.068, 0.028);
  if (i == 6) return vec3(0.018, 0.165, 0.175);
  return vec3(0.40, 0.070, 0.035);
}

// Ray-cast into the shelf behind the quad: every book has its own depth,
// height and binding, with true parallax and visible sides.
Surf books(vec3 p, vec3 d, vec3 P) {
  Surf s = base(vAxis);
  s.rough = 0.45;
  float y = p.y - 0.8;
  float row = floor(y / ROW_H);
  float yr = y - row * ROW_H;
  d.z = min(d.z, -0.04);
  float inv = 1.0 / -d.z;
  float seed = vSeed * 97.0;
  float x = p.x + 4.3 + vSeed * 31.0;
  float foot = fwidth(p.x);

  vec3 wood = vec3(0.14, 0.075, 0.035);
  if (yr < BOARD) {
    s.albedo = wood;
    if (yr > BOARD - 0.045) gold(s, P);
    return s;
  }

  float col = floor(x / CELL);
  float sx = d.x >= 0.0 ? 1.0 : -1.0;
  float tEnter = 0.0;
  float tHit = DEPTH * inv;
  int kind = 3;               // 0 spine, 1 side, 2 top, 3 back, 4 shelf floor, 5 shelf ceiling
  float hitCol = col;
  for (int i = 0; i < 7; i++) {
    float edge = (col + (sx > 0.0 ? 1.0 : 0.0)) * CELL;
    float tExit = abs(d.x) > 1e-4 ? (edge - x) / d.x : 1e5;
    vec3 h = hash32(vec2(col, row + seed));
    float inset = 0.05 + h.x * h.x * 0.30;
    float height = h.z < 0.045 ? 0.0 : 1.34 + h.y * 0.62;
    float tFront = inset * inv;
    float tBack = DEPTH * inv;
    float t0 = max(tEnter, tFront);
    float t1 = min(tExit, tBack);
    if (t0 <= t1 && height > 0.0) {
      float y0 = yr + d.y * t0;
      if (y0 >= BOARD && y0 <= height + BOARD) {
        tHit = t0; kind = t0 > tFront + 1e-4 ? 1 : 0; hitCol = col; break;
      }
      if (y0 > height + BOARD && d.y < 0.0) {
        float tTop = (height + BOARD - yr) / d.y;
        if (tTop <= t1) { tHit = tTop; kind = 2; hitCol = col; break; }
      }
    }
    float yOut = yr + d.y * min(tExit, tBack);
    if (yOut < BOARD) { tHit = (BOARD - yr) / d.y; kind = 4; break; }
    if (yOut > ROW_H) { tHit = (ROW_H - yr) / d.y; kind = 5; break; }
    if (tBack <= tExit) { tHit = tBack; kind = 3; break; }
    tEnter = tExit;
    col += sx;
  }

  vec3 hp = vec3(x + d.x * tHit, yr + d.y * tHit, -d.z * tHit);  // x, y in row, depth
  vec3 h = hash32(vec2(hitCol, row + seed));
  float set = hash12(vec2(floor((hitCol + h.x * 2.0) / 5.0), row * 3.0 + seed));
  vec3 cover = leather(fract(set + (h.x > 0.82 ? h.y : 0.0))) * (0.75 + 0.5 * h.z);

  if (kind <= 1) {
    float u = fract(hp.x / CELL);
    float height = 1.34 + h.y * 0.62;
    float v = (hp.y - BOARD) / height;
    s.albedo = cover;
    if (kind == 0) {
      float aa = clamp(fwidth(p.y) / height, 0.001, 0.05);
      float bands = softBand(v, 0.085, 0.108, aa) + softBand(v, 0.135, 0.146, aa)
                  + softBand(v, 0.845, 0.868, aa) + (h.z > 0.5 ? softBand(v, 0.90, 0.912, aa) : 0.0);
      float label = softBand(v, 0.62, 0.76, aa) * softBand(u, 0.17, 0.83, 0.04);
      float glyph = label * step(0.55, texture(uNoise, vec2(u * 0.9 + hitCol * 0.137, v * 1.7)).a);
      float g = clamp(bands * softBand(u, 0.08, 0.92, 0.03) + glyph, 0.0, 1.0);
      s.albedo = mix(s.albedo, s.albedo * 0.35, label * 0.8);
      s.metal = g;
      s.albedo *= 1.0 - g;
      s.f0 = mix(s.f0, vec3(1.0, 0.70, 0.30), g);
      s.rough = mix(0.42, 0.24, g);
      float round_ = sin(clamp(u, 0.03, 0.97) * PI);
      s.ao = 0.45 + 0.55 * sqrt(round_);
      s.N = normalize(vAxis + vTan * (u - 0.5) * 1.5);
    } else {
      s.N = -vTan * sx;
      s.ao = 0.55;
    }
  } else if (kind == 2) {
    s.albedo = vec3(0.55, 0.45, 0.28);
    s.N = vec3(0.0, 1.0, 0.0);
    s.ao = 0.7;
  } else if (kind == 3) {
    s.albedo = wood * 0.5;
    s.ao = 0.55;
  } else {
    s.albedo = wood;
    s.N = vec3(0.0, kind == 4 ? 1.0 : -1.0, 0.0);
    s.ao = 0.6;
  }
  s.ao *= mix(1.0, 0.34, clamp(hp.z / DEPTH, 0.0, 1.0));
  s.ao *= mix(0.55, 1.0, smoothstep(ROW_H, ROW_H - 0.7, hp.y));

  // far away: settle into the average so the shelves never shimmer
  float far = smoothstep(CELL * 0.45, CELL * 1.4, foot);
  if (far > 0.0) {
    vec3 avg = leather(hash12(vec2(floor(x / 1.9), row + seed))) * 0.6 + vec3(0.09, 0.05, 0.025);
    float band = softBand(fract(yr / ROW_H), 0.12, 0.8, 0.12);
    s.albedo = mix(s.albedo, avg * (0.35 + 0.75 * band), far);
    s.metal *= 1.0 - far;
    s.ao = mix(s.ao, 0.75, far);
    s.N = normalize(mix(s.N, vAxis, far));
  }

  // reading lamps tucked into some of the arches
  if (vSeed > 0.52) {
    vec3 lp = vec3(p.x + d.x * tHit, p.y + d.y * tHit, -0.75 + d.z * tHit);
    vec3 delta = vec3(0.0, 15.7, -0.25) - lp;
    float r2 = dot(delta, delta);
    s.emit += vec3(1.0, 0.55, 0.18) * (s.albedo + s.f0 * s.metal) * 26.0 / (3.0 + r2) * (1.0 - far * 0.5);
  }
  return s;
}

// ------------------------------------------------------------- stained glass
vec3 jewel(int i) {
  if (i == 0) return vec3(1.0, 0.42, 0.045);   // amber
  if (i == 1) return vec3(0.62, 0.025, 0.055); // ruby
  if (i == 2) return vec3(0.018, 0.10, 0.62);  // sapphire
  if (i == 3) return vec3(0.015, 0.40, 0.17);  // emerald
  if (i == 4) return vec3(0.02, 0.50, 0.55);   // turquoise
  if (i == 5) return vec3(0.85, 0.20, 0.30);   // rose
  return vec3(1.0, 0.82, 0.48);                // pale gold
}

float leadLine(float d, float w) {
  float aa = fwidth(d) + 1e-5;
  return smoothstep(w, w + aa, abs(d));
}

// returns colour and writes 1.0 into g where the surface is gilded tracery
vec3 domeGlass(vec3 lp, float oc, out float g) {
  vec3 n = normalize(lp);
  float th = acos(clamp(n.y, -1.0, 1.0));
  float ph = atan(n.x, n.z);
  float v = (th - oc) / (PI * 0.5 - oc);
  const float N = 24.0;
  float s = ph / TAU * N + 0.5;
  float u = fract(s) - 0.5;
  float m = abs(u) * 2.0;
  float sid = mod(floor(s), 2.0);
  float lead = leadLine(1.0 - m, 0.05);
  vec3 c;
  g = 0.0;
  if (v < 0.05) {
    g = 1.0; return vec3(0.0);
  } else if (v < 0.47) {
    float vv = (v - 0.05) / 0.42;
    float petal = m / 0.82 - pow(max(1.0 - pow(abs((vv - 0.52) * 2.08), 2.0), 0.0), 0.85);
    c = petal < 0.0 ? (sid < 0.5 ? mix(jewel(1), jewel(0), smoothstep(0.15, 0.9, vv)) : mix(jewel(5), jewel(0), vv)) : jewel(2);
    if (petal < -0.46) c = mix(jewel(6), jewel(0), smoothstep(0.35, 0.8, vv));
    lead *= leadLine(petal, 0.035) * leadLine(petal + 0.46, 0.03);
    lead *= leadLine(fract(vv * 7.0 + m * 1.4) - 0.5, 0.035);
  } else if (v < 0.60) {
    vec2 q = vec2(u * (TAU / N) * sin(th) * 100.0, (v - 0.535) * (PI * 0.5 - oc) * 100.0);
    float r = length(q);
    float a = atan(q.y, q.x);
    float spoke = fract(a * 8.0 / TAU);
    if (r < 1.5) c = jewel(6);
    else if (r < 5.6) c = spoke < 0.5 ? jewel(4) : jewel(3);
    else if (r < 7.0) c = jewel(0);
    else c = jewel(2) * 0.8;
    lead *= leadLine(r - 1.5, 0.25) * leadLine(r - 5.6, 0.25) * leadLine(r - 7.0, 0.25);
    if (r > 1.5 && r < 5.6) lead *= leadLine(abs(spoke - 0.5) - 0.25 + 0.25, 0.02) * leadLine(spoke - 0.5, 0.02);
  } else if (v < 0.93) {
    float u2 = fract(s * 2.0) - 0.5;
    float vv = (v - 0.60) / 0.33;
    float arch = vv > 0.3 ? abs(u2) - 0.36 : length(vec2(u2 / 0.36, (vv - 0.3) / 0.27)) * 0.36 - 0.36;
    if (arch < 0.0) {
      vec2 dg = vec2(u2 * 3.0 + vv * 4.0, u2 * 3.0 - vv * 4.0);
      float k = mod(floor(dg.x) + floor(dg.y), 3.0);
      c = k < 0.5 ? jewel(4) : k < 1.5 ? jewel(3) : jewel(6) * 0.7;
      if (abs(u2) > 0.27) c = jewel(0);
      lead *= leadLine(fract(dg.x) - 0.0, 0.05) * leadLine(fract(dg.y), 0.05) * leadLine(abs(u2) - 0.27, 0.012);
    } else {
      c = mix(jewel(2), jewel(1), step(0.5, fract(vv * 3.0)) * 0.7);
    }
    lead *= leadLine(arch, 0.022);
  } else {
    g = 1.0; return vec3(0.0);
  }
  lead *= leadLine(v - 0.47, 0.006) * leadLine(v - 0.60, 0.006) * leadLine(v - 0.05, 0.006);
  float cell = hash12(floor(vec2(ph * 90.0, th * 90.0)));
  float ripple = texture(uNoise, vec2(ph * 1.7, th * 2.9)).g;
  return c * (0.72 + 0.35 * cell + 0.5 * (ripple - 0.4)) * mix(0.03, 1.0, lead);
}

vec3 windowGlass(vec2 uv) {
  vec2 q = vec2((uv.x - 0.5) * 2.0, uv.y);
  float top = q.y > 0.78 ? length(vec2(q.x, (q.y - 0.78) / 0.2)) : abs(q.x);
  float frame = top - 0.94;
  if (frame > 0.0) return vec3(0.0);
  float lead = leadLine(frame + 0.1, 0.018) * leadLine(q.x, 0.015) * leadLine(abs(q.x) - 0.5, 0.012);
  vec2 dg = vec2(q.x * 2.2 + q.y * 9.0, q.x * 2.2 - q.y * 9.0);
  lead *= leadLine(fract(dg.x), 0.045) * leadLine(fract(dg.y), 0.045);
  float k = hash12(floor(dg));
  vec3 c = frame > -0.1 ? jewel(0) : (abs(q.x) < 0.5 ? (k < 0.55 ? jewel(6) : jewel(4)) : (k < 0.5 ? jewel(2) : jewel(1)));
  vec2 med = vec2(q.x * 6.0, (q.y - 0.6) * 24.0);
  float r = length(med);
  if (r < 4.0) c = r < 1.5 ? jewel(1) : (fract(atan(med.y, med.x) * 6.0 / TAU) < 0.5 ? jewel(0) : jewel(3));
  lead *= leadLine(r - 4.0, 0.22) * leadLine(r - 1.5, 0.18);
  return c * (0.75 + 0.5 * hash12(floor(dg) + 3.0)) * mix(0.04, 1.0, lead);
}

// ------------------------------------------------------------------ surfaces
Surf surface(vec3 P, vec3 N, vec3 V) {
  Surf s = base(N);
  vec3 white = vec3(0.88, 0.835, 0.735);
  vec3 veinC = vec3(0.34, 0.285, 0.215);
  if (vMat == 0) {
    s.albedo = marble(P, white, veinC, 0.62);
    s.rough = 0.22;
  } else if (vMat == 1) {
    gold(s, P);
  } else if (vMat == 2) {
    vec3 rd = -V;
    vec3 d = vec3(dot(rd, vTan), rd.y, dot(rd, vAxis));
    s = books(vL, d, P);
  } else if (vMat == 3) {
    s.albedo = vec3(0.16, 0.085, 0.040) * (0.8 + 0.5 * texture(uNoise, vec2(P.x + P.z, P.y * 8.0) * 0.07).r);
    s.rough = 0.35;
    if (N.y > 0.7) gold(s, P);
  } else if (vMat == 4) {
    s.albedo = vec3(0.1);
    s.emit = vec3(1.0, 0.62, 0.24) * 9.0;
  } else if (vMat == 5) {
    vec3 c = windowGlass(vUv);
    float frame = step(1e-4, dot(c, vec3(1.0)));
    if (frame < 0.5) { s.albedo = marble(P, white, veinC, 0.5); }
    else {
      float sunSide = pow(max(dot(-N, uSunDir) * 0.5 + 0.5, 0.0), 2.0);
      s.albedo = vec3(0.0);
      s.emit = c * (1.0 + 1.5 * sunSide);
      s.rough = 0.12;
    }
  } else if (vMat == 6) {
    s.albedo = marble(P, vec3(0.72, 0.68, 0.58), veinC, 0.5);
    vec2 g = vec2(P.x + P.z, P.x - P.z) / 8.485;
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    float aa = clamp(fwidth(g.x), 0.001, 0.05);
    if (mod(cell.x + cell.y, 2.0) > 0.5) s.albedo = marble(P, vec3(0.045, 0.19, 0.21), vec3(0.42, 0.36, 0.2), 0.8);
    float edge = max(abs(f.x), abs(f.y));
    float inlay = smoothstep(0.468 - aa, 0.468 + aa, edge) + softBand(edge, 0.30, 0.325, aa) + softBand(length(f), 0.09, 0.14, aa);
    float rr = length(P.xz - ROT_C);
    if (rr < 94.0) {
      float a = atan(P.x - ROT_C.x, P.z - ROT_C.y);
      float star = mix(17.0, 52.0, pow(abs(cos(a * 4.0)), 14.0));
      float star2 = mix(15.0, 34.0, pow(abs(sin(a * 4.0)), 10.0));
      float aw = fwidth(rr) + 0.03;
      s.albedo = marble(P, rr < 58.0 ? vec3(0.78, 0.72, 0.62) : vec3(0.05, 0.17, 0.20), veinC, 0.6);
      if (rr < star2) s.albedo = marble(P, vec3(0.06, 0.20, 0.23), vec3(0.45, 0.38, 0.2), 0.9);
      if (rr < star && rr >= star2) s.albedo = marble(P, vec3(0.50, 0.26, 0.17), veinC, 0.9);
      inlay = softBand(rr, star - 0.45, star + 0.2, aw) + softBand(rr, star2 - 0.4, star2 + 0.2, aw)
            + softBand(rr, 57.0, 58.6, aw) + softBand(rr, 62.0, 62.7, aw) + softBand(rr, 90.0, 92.5, aw)
            + softBand(rr, 8.0, 9.4, aw) + (1.0 - smoothstep(3.0, 3.0 + aw, rr))
            + softBand(rr, 63.0, 89.0, aw) * softBand(abs(fract(a * 36.0 / TAU) - 0.5), 0.0, 0.035, 0.01);
    }
    s.rough = 0.16;
    inlay = clamp(inlay, 0.0, 1.0);
    if (inlay > 0.0) {
      Surf gs = s; gold(gs, P);
      s.albedo = mix(s.albedo, vec3(0.30, 0.19, 0.06), inlay);
      s.f0 = mix(s.f0, gs.f0, inlay);
      s.metal = inlay * 0.7;
    }
  } else if (vMat == 7) {
    s.albedo = marble(P, vec3(0.028, 0.095, 0.24), vec3(0.55, 0.42, 0.18), 1.3);
    s.rough = 0.16;
  } else if (vMat == 8) {
    s.albedo = marble(P, vec3(0.70, 0.50, 0.39), vec3(0.88, 0.80, 0.68), 0.75);
    s.rough = 0.22;
  } else if (vMat == 9) {
    gold(s, P);
    float a = vUv.x * 360.0;
    float fw = fwidth(a);
    float tick = 1.0 - smoothstep(0.12, 0.12 + fw, abs(fract(a * 0.5) - 0.5));
    float major = 1.0 - smoothstep(0.5, 0.5 + fw, abs(mod(a, 30.0) - 15.0));
    float vis = clamp(1.4 - fw, 0.0, 1.0);
    float groove = (tick * 0.55 + major) * vis;
    s.f0 *= 1.0 - 0.7 * clamp(groove, 0.0, 1.0);
    s.rough = 0.16 + 0.3 * clamp(groove, 0.0, 1.0);
  } else if (vMat == 10) {
    vec3 n = normalize(vL);
    vec2 uv = vec2(atan(n.x, n.z) / TAU, asin(clamp(n.y, -1.0, 1.0)) / PI);
    float land = smoothstep(0.50, 0.56, texture(uNoise, uv * vec2(2.0, 2.0)).r);
    float lines = 1.0 - leadLine(fract(uv.x * 24.0) - 0.5, 0.02) * leadLine(fract(uv.y * 18.0) - 0.5, 0.02);
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.0);
    gold(s, P);
    s.emit = vec3(1.0, 0.55, 0.18) * (0.35 + land * 3.2 + lines * 2.0 + rim * 4.0)
           + vec3(0.1, 0.8, 0.75) * rim * 1.5;
  } else if (vMat == 11) {
    vec2 g = vec2(vUv.x * 26.0, vUv.y * 30.0);
    vec2 f = abs(fract(g) - 0.5);
    float e = max(f.x, f.y);
    s.albedo = marble(P, white, veinC, 0.6);
    s.ao = e < 0.30 ? 0.45 : 1.0;
    if (e > 0.30 && e < 0.36) gold(s, P);
    if (length(fract(g) - 0.5) < 0.1) gold(s, P);
  } else if (vMat == 12) {
    float g;
    vec3 c = domeGlass(vL, ${(34 * Math.PI / 180).toFixed(5)}, g);
    if (g > 0.5) { gold(s, P); s.emit = vec3(0.16, 0.10, 0.035); }
    else {
      float sunSide = pow(max(dot(normalize(vL), uSunDir), 0.0), 5.0);
      s.albedo = vec3(0.0);
      s.f0 = vec3(0.02);
      s.emit = c * (1.25 + 1.35 * sunSide);
    }
  } else if (vMat == 13) {
    float line = step(0.5, fract(vUv.y * 16.0)) * step(0.1, vUv.x) * step(vUv.x, 0.9)
               * step(0.45, texture(uNoise, vUv * vec2(1.3, 3.0)).a);
    s.albedo = mix(vec3(0.75, 0.62, 0.40), vec3(0.12, 0.07, 0.04), line);
    s.emit = vec3(1.0, 0.72, 0.30) * (0.35 + line * 1.4);
    s.rough = 0.7;
  } else if (vMat == 14) {
    s.albedo = marble(P, vec3(0.93, 0.91, 0.87), vec3(0.50, 0.45, 0.37), 0.7);
    s.rough = 0.2;
    s.emit = s.albedo * vec3(0.15, 0.115, 0.075);   // the white stair stone holds the light
  } else if (vMat == 16) {   // coffered underside of a spiral stair; uv.x counts turns
    s.albedo = marble(P, vec3(0.93, 0.91, 0.87), vec3(0.50, 0.45, 0.37), 0.7);
    s.rough = 0.22;
    s.ao = mix(0.42, 1.0, smoothstep(0.0, 0.75, vUv.y));
    float rib = abs(fract(vUv.x * 9.0) - 0.5);
    float aa = fwidth(vUv.x * 9.0) + 1e-4;
    float gild = max(1.0 - smoothstep(0.035, 0.035 + aa, rib), 1.0 - smoothstep(0.022, 0.03, abs(vUv.y - 0.62)));
    s.ao *= mix(1.0, 0.72, smoothstep(0.30, 0.42, rib) * 0.0 + (1.0 - smoothstep(0.05, 0.2, rib)));
    s.emit = s.albedo * vec3(0.14, 0.11, 0.078) * s.ao;
    if (gild > 0.5) gold(s, P);
  } else if (vMat == 15) {
    if (vSeed > 0.52) { s.albedo = vec3(0.1); s.emit = vec3(1.0, 0.62, 0.24) * 7.0; }
    else gold(s, P);
  }
  return s;
}

void main() {
  if (uClip > 0.5 && vW.y < 0.0) discard;
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  Surf s = surface(vW, N, V);
  N = s.N;
  float ao = vAO * s.ao;
  vec3 diff = s.albedo * (1.0 - s.metal);

  float NoL = max(dot(N, uSunDir), 0.0);
  float NoV = max(dot(N, V), 0.02);
  vec3 col = vec3(0.0);
  if (NoL > 0.0) {
    float sh = sunShadow(vW + normalize(vN) * (gl_FrontFacing ? 0.07 : -0.07) + uSunDir * 0.05);
    vec3 sun = uSunColor * sh * (vec3(0.07) + gobo(vW, 0.0) * 1.12);
    vec3 H = normalize(V + uSunDir);
    float a = max(s.rough * s.rough, 0.012);
    float NoH = max(dot(N, H), 0.0);
    float dd = NoH * NoH * (a * a - 1.0) + 1.0;
    float D = a * a / (PI * dd * dd);
    vec3 F = s.f0 + (1.0 - s.f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0);
    vec3 spec = min(D * F * 0.25 / (NoV * 0.6 + 0.2), vec3(14.0));
    col += (diff + spec) * sun * NoL;
  }
  col += diff * ambientLight(vW, N) * ao;
  vec3 R = reflect(-V, N);
  vec3 Fr = s.f0 + (max(vec3(1.0 - s.rough), s.f0) - s.f0) * pow(1.0 - NoV, 5.0);
  float inside = mix(1.0, 0.3, smoothstep(6.5, 14.0, vW.z));
  col += envLight(R, s.rough, vW) * Fr * ao * mix(0.45, 1.0, s.metal) * inside;

  // light bouncing off the water, rippling across everything just above it
  if (vW.y < 34.0 && vMat != 6 && vMat != 14 && vMat != 16) {
    float down = clamp(0.55 - N.y, 0.0, 1.0);
    float c = caustic(vec2(vW.x + vW.z * 0.62, vW.y * 1.4 + vW.z * 0.21) * 0.085, uTime * 0.55);
    float k = (1.0 - smoothstep(1.0, 22.0, vW.y)) * down * inside;
    col += (diff + s.f0 * s.metal * 0.5) * vec3(0.55, 0.95, 0.88) * c * k * 0.55;
  }
  // under the surface: dancing caustics on the floor and submerged stone
  if (vW.y < 0.0) {
    float c = caustic(vW.xz * 0.14 + vec2(0.0, vW.y * 0.2), uTime * 0.62);
    float c2 = caustic(vW.xz * 0.063 + 0.4, uTime * 0.4);
    float lit = sunShadow(vW) * (0.45 + dot(gobo(vW, 0.1), vec3(0.4)));
    col += diff * uSunColor * (c * 0.55 + c2 * 0.3) * lit * inside;
  }
  col += s.emit;
  col = applyFog(col, vW);
  fragColor = vec4(col, 1.0);
}
`;

const DEPTH_VERT = /* glsl */`
void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = modelMatrix * instanceMatrix;
  #endif
  gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.0);
}
`;
const DEPTH_FRAG = /* glsl */`void main() {}`;

export function createMaterials(G) {
  const surface = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: G, vertexShader: VERT, fragmentShader: FRAG,
  });
  const twoSided = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: G, vertexShader: VERT, fragmentShader: FRAG,
    side: THREE.DoubleSide,
  });
  const depth = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG,
    side: THREE.DoubleSide, colorWrite: false,
  });
  return { surface, twoSided, depth };
}
