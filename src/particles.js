// Drifting manuscript pages, dust motes in the sunbeams, stardust around the astrolabes.
import * as THREE from 'three';
import { COMMON } from './glsl.js';
import { HERO_PAGES, heroPageMotion, cameraAt, mulberry32, STAIRS, ASTROLABES } from './choreography.js';

// ------------------------------------------------------------------ pages
const PAGE_VERT = /* glsl */`
in vec4 aPos;   // xyz anchor, w mode
in vec4 aMot;   // mode parameters
in vec4 aVel;   // xyz velocity, w size
in float aSeed;
uniform float uTime;
out vec2 vUv;
out vec3 vN;
out vec3 vW;
flat out float vS;

mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1,0,0, 0,c,s, 0,-s,c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c,0,-s, 0,1,0, s,0,c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c,s,0, -s,c,0, 0,0,1); }

void main() {
  float t = uTime;
  int mode = int(aPos.w + 0.5);
  float k = aSeed * 61.0;
  float size = aVel.w;
  vec3 c = aPos.xyz;
  float yaw, pitch, roll;
  float flutter = 1.0;
  if (mode == 0) {            // free drift
    c += vec3(sin(t * 0.21 + k) * 1.7 + sin(t * 0.47 + k * 2.0) * 0.5, 0.0, cos(t * 0.17 + k * 1.3) * 1.7);
    c.y = 0.7 + mod(aPos.y - t * aMot.x, aMot.y) + sin(t * 0.7 + k) * 0.35;
    yaw = k + t * (aSeed - 0.5) * 0.9;
    pitch = -1.1 + sin(t * (0.5 + aSeed) + k) * 0.9;
    roll = sin(t * (0.4 + aSeed * 0.7) + k * 3.0) * 0.8;
  } else if (mode == 1) {     // rising helical stream
    float h = mod(aMot.w + t * aVel.y, aMot.x);
    float a = aMot.y + t * aMot.z + h * 0.075;
    float rad = aVel.x * (1.0 + 0.16 * sin(h * 0.11 + k)) + sin(t * 0.6 + k) * 0.5;
    c += vec3(cos(a) * rad, h, sin(a) * rad);
    yaw = -a + sin(t * 1.1 + k) * 0.4;
    pitch = sin(t * 0.9 + k) * 0.7 - 0.5;
    roll = sin(t * 1.4 + k * 2.0) * 0.6 + 0.35;
    size *= smoothstep(0.0, 3.0, h) * smoothstep(aMot.x, aMot.x - 6.0, h);
  } else if (mode == 2) {     // scripted pass in front of the lens
    float dt = t - aMot.x;
    c += aVel.xyz * dt + vec3(sin(dt * 2.3 + k) * 0.12, sin(dt * 3.1 + k) * 0.09, cos(dt * 1.9) * 0.1);
    yaw = k + dt * 1.3;
    pitch = -0.7 + sin(dt * 2.4 + k) * 0.8;
    roll = sin(dt * 1.8 + k) * 0.9;
    if (abs(dt) > 3.2) size = 0.0;
    flutter = 1.4;
  } else {                    // resting on the water
    c.y = 0.018 + sin(t * 1.3 + k) * 0.007;
    yaw = k + sin(t * 0.14 + k) * 0.35;
    pitch = -1.5708 + sin(t * 0.9 + k) * 0.025;
    roll = sin(t * 0.8 + k * 2.0) * 0.03;
    flutter = 0.12;
  }
  mat3 R = rotY(yaw) * rotX(pitch) * rotZ(roll);
  // paper curl
  float bendA = (0.14 + 0.12 * sin(t * (2.0 + aSeed * 2.0) + k)) * flutter;
  float phase = t * 3.4 + k;
  vec3 p = position;
  float x = p.x, y = p.y;
  p.z = bendA * (4.0 * x * x - 0.35) + 0.07 * flutter * sin(x * 5.0 + y * 2.0 + phase);
  vec3 n = vec3(-(8.0 * bendA * x + 0.35 * flutter * cos(x * 5.0 + y * 2.0 + phase)),
                -0.14 * flutter * cos(x * 5.0 + y * 2.0 + phase), 1.0);
  vec3 w = c + R * (p * size);
  vUv = uv;
  vN = normalize(R * n);
  vW = w;
  vS = aSeed;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const PAGE_FRAG = /* glsl */`
precision highp float;
${COMMON}
in vec2 vUv;
in vec3 vN;
in vec3 vW;
flat in float vS;
out vec4 fragColor;
void main() {
  if (uClip > 0.5 && vW.y < 0.0) discard;
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  vec2 uv = vUv;
  float grain = texture(uNoise, uv * 0.35 + vS).g;
  vec3 paper = mix(vec3(0.84, 0.74, 0.52), vec3(0.92, 0.86, 0.68), grain);
  vec2 edge = min(uv, 1.0 - uv);
  paper *= 0.75 + 0.25 * smoothstep(0.0, 0.14, min(edge.x, edge.y));
  float rows = uv.y * 25.0;
  float row = floor(rows);
  float margin = step(0.12, uv.x) * step(uv.x, 0.88) * step(0.1, uv.y) * step(uv.y, 0.9);
  float aa = clamp(1.2 - fwidth(rows) * 1.5, 0.0, 1.0);
  float line = softBand(fract(rows), 0.3, 0.62, 0.08);
  float word = step(0.42, texture(uNoise, vec2(uv.x * 0.55 + row * 0.173 + vS, row * 0.0713)).a);
  float ink = margin * line * word * aa + margin * 0.22 * (1.0 - aa);
  vec2 cap = abs(uv - vec2(0.22, 0.81)) - vec2(0.09, 0.072);
  float capital = 1.0 - step(0.0, max(cap.x, cap.y));
  paper = mix(paper, vec3(0.13, 0.075, 0.04), ink * (1.0 - capital) * 0.85);
  paper = mix(paper, vec3(0.85, 0.50, 0.10), capital);
  paper = mix(paper, vec3(0.45, 0.04, 0.04), capital * step(length((uv - vec2(0.22, 0.81)) * vec2(1.0, 1.36)), 0.055));

  float sh = sunShadow(vW);
  vec3 sun = uSunColor * sh * (vec3(0.2) + gobo(vW, 0.06));
  float front = max(dot(N, uSunDir), 0.0);
  float through = max(-dot(N, uSunDir), 0.0);
  float halo = pow(max(dot(-V, uSunDir), 0.0), 3.0);
  vec3 col = paper * (ambientLight(vW, N) * 0.9 + sun * (front * 0.62 + through * 0.4 + halo * 0.55));
  col += paper * vec3(1.0, 0.72, 0.36) * 0.16;      // faint inner glow
  float rim = 1.0 - smoothstep(0.0, 0.05, min(edge.x, edge.y));
  col += vec3(1.0, 0.7, 0.3) * rim * (0.25 + halo * 1.5);
  col = applyFog(col, vW);
  fragColor = vec4(col, 1.0);
}
`;

function buildPages(scene, G) {
  const rand = mulberry32(2024);
  const aPos = [], aMot = [], aVel = [], aSeed = [];
  const add = (pos, mode, mot, vel, size) => {
    aPos.push(...pos, mode); aMot.push(...mot); aVel.push(...vel, size); aSeed.push(rand());
  };
  // loose pages drifting along the journey
  for (let i = 0; i < 520; i++) {
    const z = 40 - rand() * 290;
    const wide = z < 8 ? 34 : 7.5;
    const x = (rand() - 0.5) * 2 * wide;
    const high = z < 8 ? 40 : 15;
    add([x, rand() * high, z], 0, [0.25 + rand() * 0.45, high, 0, 0], [0, 0, 0], 0.36 + rand() * 0.34);
  }
  // spiral rivers of pages: around two staircases and up the rotunda
  const stream = (cx, cz, radius, height, count, w, rise, size, spread) => {
    for (let i = 0; i < count; i++) {
      add([cx, 0.8 + (rand() - 0.5) * spread, cz], 1,
        [height, (i % 3) / 3 * Math.PI * 2 + rand() * 0.7, w, rand() * height],
        [radius + (rand() - 0.5) * spread, rise, 0], size * (0.7 + rand() * 0.6));
    }
  };
  stream(STAIRS[0].x, STAIRS[0].z, STAIRS[0].r + 3.2, 66, 170, 0.22, 1.5, 0.5, 2.2);
  stream(STAIRS[1].x, STAIRS[1].z, STAIRS[1].r + 3.8, 100, 220, -0.19, 1.8, 0.6, 2.6);
  stream(ASTROLABES[1].p[0], ASTROLABES[1].p[2], 55, 300, 620, 0.085, 4.2, 1.3, 11);
  stream(ASTROLABES[1].p[0], ASTROLABES[1].p[2], 28, 330, 240, -0.12, 5.0, 1.0, 5);
  stream(ASTROLABES[0].p[0], ASTROLABES[0].p[2], 17, 60, 120, 0.2, 1.4, 0.55, 3);
  // scripted passes
  for (const h of HERO_PAGES) {
    const m = heroPageMotion(h);
    add(m.p0, 2, [h.t, 0, 0, 0], m.v, h.size);
  }
  // a few resting on the water
  for (let i = 0; i < 46; i++) {
    const t = rand() * 40;
    const c = cameraAt(t);
    add([c.pos[0] + (rand() - 0.5) * 17, 0, c.pos[2] - 4 - rand() * 18], 3, [0, 0, 0, 0], [0, 0, 0], 0.36 + rand() * 0.2);
  }
  add([0.55, 0, 49.2], 3, [0, 0, 0, 0], [0, 0, 0], 0.62);

  const base = new THREE.PlaneGeometry(1, 1.36, 10, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  g.setAttribute('uv', base.attributes.uv);
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(aPos), 4));
  g.setAttribute('aMot', new THREE.InstancedBufferAttribute(new Float32Array(aMot), 4));
  g.setAttribute('aVel', new THREE.InstancedBufferAttribute(new Float32Array(aVel), 4));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(aSeed), 1));
  g.instanceCount = aSeed.length;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: G, vertexShader: PAGE_VERT, fragmentShader: PAGE_FRAG, side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  scene.add(mesh);
}

// ------------------------------------------------------------------ motes
const MOTE_VERT = /* glsl */`
${COMMON}
in vec4 aSeed;
in vec4 aOrbit;      // xyz centre, w radius (0 for free-floating dust)
uniform vec3 uBoxCenter;
uniform float uProj;
out vec3 vCol;
out float vBig;
void main() {
  float t = uTime;
  vec3 p;
  float worldSize, lum;
  vec3 tint;
  if (aOrbit.w <= 0.0) {
    vec3 ext = vec3(54.0, 32.0, 54.0);
    vec3 drift = vec3(sin(t * 0.13 + aSeed.w * 6.0) * 0.9 + t * 0.10,
                      t * (0.04 + 0.12 * aSeed.w) + sin(t * 0.23 + aSeed.x * 9.0) * 0.45,
                      cos(t * 0.11 + aSeed.y * 7.0) * 0.9);
    p = mod(aSeed.xyz * ext + drift - uBoxCenter + ext * 0.5, ext) - ext * 0.5 + uBoxCenter;
    vec3 beam = gobo(p, 0.04);
    float sh = sunShadow(p);
    tint = beam * sh * 5.4 + vec3(0.075, 0.060, 0.038);
    worldSize = 0.016 + 0.07 * pow(aSeed.w, 5.0);
    lum = 1.0;
    // fade at the edges of the volume
    vec3 q = abs(p - uBoxCenter) / (ext * 0.5);
    lum *= 1.0 - smoothstep(0.75, 1.0, max(q.x, max(q.y, q.z)));
  } else {
    float a = aSeed.x * TAU + t * (0.06 + 0.2 * aSeed.y) * (aSeed.z > 0.5 ? 1.0 : -1.0);
    float incl = (aSeed.z - 0.5) * 2.4 + sin(aSeed.w * 40.0) * 0.4;
    float r = aOrbit.w * (1.05 + 0.5 * aSeed.w * aSeed.w);
    vec3 o = vec3(cos(a) * r, sin(a) * sin(incl) * r * 0.6 + (aSeed.y - 0.5) * aOrbit.w * 0.5, sin(a) * cos(incl) * r);
    p = aOrbit.xyz + o;
    tint = vec3(1.0, 0.68, 0.26) * 2.2;
    worldSize = 0.07 + 0.2 * pow(aSeed.w, 6.0);
    lum = 0.8;
  }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float dist = -mv.z;
  float px = worldSize * uProj / max(dist, 0.2);
  float blur = max(0.0, 5.0 - dist) * 1.6;            // soft bokeh close to the lens
  px *= 1.0 + blur;
  float size = clamp(px, 2.0, 46.0);
  float energy = min(1.0, px * px / 4.0);       // sub-pixel dust fades instead of fizzing
  float twinkle = 0.62 + 0.38 * sin(t * (1.0 + 3.0 * aSeed.x) + aSeed.y * 31.0);
  vec3 dir = normalize(p - cameraPosition);
  float scatter = 0.6 + 1.3 * pow(max(dot(dir, uSunDir), 0.0), 3.0);
  vBig = smoothstep(6.0, 20.0, size);
  vCol = tint * lum * energy * twinkle * scatter / (1.0 + blur * blur * 0.5)
       * exp(-uFogDensity * dist) * smoothstep(0.25, 1.0, dist);
  if (p.y < 0.04) vCol = vec3(0.0);
  gl_PointSize = size;
  gl_Position = projectionMatrix * mv;
}
`;

const MOTE_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uDepth;
in vec3 vCol;
in float vBig;
out vec4 fragColor;
void main() {
  if (gl_FragCoord.z > texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r) discard;
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float soft = exp(-r * r * 4.0) * smoothstep(1.0, 0.7, r);
  float disc = smoothstep(1.0, 0.82, r) * (0.32 + 0.18 * smoothstep(0.55, 0.9, r));
  fragColor = vec4(vCol * mix(soft, disc, vBig), 1.0);
}
`;

function buildMotes(motes, G, uniforms) {
  const rand = mulberry32(99);
  const seeds = [], orbits = [];
  for (let i = 0; i < 40000; i++) { seeds.push(rand(), rand(), rand(), rand()); orbits.push(0, 0, 0, 0); }
  for (const a of ASTROLABES) {
    const n = Math.round(a.r * 55);
    for (let i = 0; i < n; i++) { seeds.push(rand(), rand(), rand(), rand()); orbits.push(...a.p, a.r); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(seeds.length / 4 * 3), 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 4));
  g.setAttribute('aOrbit', new THREE.Float32BufferAttribute(orbits, 4));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...G, ...uniforms },
    vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  pts.frustumCulled = false;
  motes.add(pts);
}

export function buildParticles(scene, moteScene, G) {
  buildPages(scene, G);
  const uniforms = { uBoxCenter: { value: new THREE.Vector3() }, uProj: { value: 1000 }, uDepth: { value: null } };
  buildMotes(moteScene, G, uniforms);
  return uniforms;
}
