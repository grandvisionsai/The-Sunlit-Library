// Offline film renderer. Each frame is the average of many sub-frames, each with
// its own instant (motion blur), lens position (depth of field), sub-pixel offset
// (anti-aliasing) and sun angle (soft shadows). Then volumetric light, bloom and grade.
import * as THREE from 'three';
import { COMMON } from './glsl.js';
import { LAYER_NEAR, LAYER_FAR } from './architecture.js';
import { SUN_DIR, FPS, DROPS, cameraAt, exposureAt, fadeAt } from './choreography.js';

const QUAD_VERT = /* glsl */`
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const AO_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform float uSeed;
in vec2 vUv;
out vec4 fragColor;
vec3 viewPos(vec2 uv) {
  float z = texture(uDepth, uv).r;
  vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
void main() {
  vec3 col = texture(uColor, vUv).rgb;
  float z = texture(uDepth, vUv).r;
  if (z >= 0.99999) { fragColor = vec4(col, 1.0); return; }
  vec3 P = viewPos(vUv);
  vec2 texel = 1.0 / vec2(textureSize(uDepth, 0));
  vec3 xa = viewPos(vUv + vec2(texel.x, 0.0)) - P, xb = P - viewPos(vUv - vec2(texel.x, 0.0));
  vec3 ya = viewPos(vUv + vec2(0.0, texel.y)) - P, yb = P - viewPos(vUv - vec2(0.0, texel.y));
  vec3 N = normalize(cross(abs(xa.z) < abs(xb.z) ? xa : xb, abs(ya.z) < abs(yb.z) ? ya : yb));
  float dist = -P.z;
  float radius = clamp(dist * 0.055, 0.45, 3.2);
  vec2 sr = vec2(uProj[0][0], uProj[1][1]) * radius * 0.5 / dist;
  sr *= min(1.0, 0.09 / sr.y);
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uSeed);
  float occ = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = (float(i) * 2.39996) + n * 6.2831853;
    float r = sqrt((float(i) + fract(n * 7.31)) / 12.0);
    vec3 v = viewPos(vUv + vec2(cos(a), sin(a)) * r * sr) - P;
    float len = length(v) + 1e-4;
    occ += max(dot(N, v) / len - 0.08, 0.0) * (1.0 - smoothstep(radius, radius * 2.0, len));
  }
  float ao = clamp(1.0 - occ / 12.0 * 1.85, 0.0, 1.0);
  ao = mix(ao, 1.0, smoothstep(90.0, 300.0, dist));
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  ao = mix(ao, 1.0, smoothstep(1.6, 4.0, lum));
  fragColor = vec4(col * ao, 1.0);
}
`;

const ACC_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uColor;
uniform float uWeight;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec3 c = texture(uColor, vUv).rgb;
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  fragColor = vec4(min(c, vec3(120.0)) * uWeight, uWeight);
}
`;

const VOL_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform sampler2D uDepth;
uniform mat4 uInvViewProj;
uniform vec3 uCam;
uniform float uFrame;
in vec2 vUv;
out vec4 fragColor;
vec3 worldAt(vec2 uv, float z) {
  vec4 w = uInvViewProj * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  return w.xyz / w.w;
}
void main() {
  float z = texture(uDepth, vUv).r;
  vec3 rd = normalize(worldAt(vUv, 0.5) - uCam);
  float tScene = z >= 0.99999 ? 380.0 : distance(worldAt(vUv, z), uCam);
  if (rd.y < 0.0 && uCam.y > 0.0) tScene = min(tScene, uCam.y / -rd.y);
  float tMax = min(tScene, 380.0);
  const int STEPS = 96;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.61803);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    float u = (float(i) + j) / float(STEPS);
    float t = tMax * u * (0.35 + 0.65 * u);
    float dt = tMax * (0.35 + 1.3 * u) / float(STEPS);
    vec3 p = uCam + rd * t;
    vec3 b = gobo(p, 0.015 + t * 0.00012);
    float hero = heroShafts(p, 0.06);
    if (b.r + b.g + b.b < 0.01) continue;
    b = max(b - vec3(1.0, 0.93, 0.82) * hero * 0.85, 0.0);
    // break each opening into separate shafts (constant along the sun's direction)
    vec2 q = p.xz - uSunDir.xz * (p.y / uSunDir.y);
    float s1 = smoothstep(0.40, 0.66, textureLod(uNoise, q * 0.0135, 0.0).g);
    float s2 = smoothstep(0.38, 0.64, textureLod(uNoise, q * 0.051 + 0.31, 0.0).r);
    b *= s1 * (0.04 + 3.6 * s2 * s2 * s2) * 1.9 + 0.012;
    b += vec3(1.0, 0.86, 0.62) * hero * (1.1 + 3.6 * s2 * s2);
    float sh = sunShadow(p);
    if (sh <= 0.0) continue;
    float n = textureLod(uNoise, p.xz * 0.019 + vec2(p.y * 0.0117, -p.y * 0.0071) + uTime * vec2(0.0035, 0.0022), 0.0).r;
    float dust = 0.25 + 1.6 * smoothstep(0.30, 0.72, n);
    float inside = mix(1.0, 2.2, smoothstep(6.5, 14.0, p.z));
    float rr = length(p.xz - ROT_C);
    if (rr < 101.0) inside *= mix(0.47, 0.12, smoothstep(34.0, 78.0, rr));
    acc += b * sh * dust * dt * inside * exp(-t * 0.0052) * smoothstep(1.0, 9.0, t);
  }
  float c = dot(rd, uSunDir);
  const float gg = 0.52;
  float hg = (1.0 - gg * gg) / pow(1.0 + gg * gg - 2.0 * gg * c, 1.5);
  float phase = 0.40 + 0.34 * hg;
  fragColor = vec4(acc * uSunColor * phase * 0.00118, 1.0);
}
`;

const DOWN_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uFirst;
in vec2 vUv;
out vec4 fragColor;
vec3 s(float x, float y) { return texture(uSrc, vUv + uTexel * vec2(x, y)).rgb; }
float w(vec3 c) { return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)) * uFirst); }
void main() {
  vec3 a = s(-2.0, 2.0), b = s(0.0, 2.0), c = s(2.0, 2.0);
  vec3 d = s(-2.0, 0.0), e = s(0.0, 0.0), f = s(2.0, 0.0);
  vec3 g = s(-2.0, -2.0), h = s(0.0, -2.0), i = s(2.0, -2.0);
  vec3 j = s(-1.0, 1.0), k = s(1.0, 1.0), l = s(-1.0, -1.0), m = s(1.0, -1.0);
  vec3 q0 = (j + k + l + m) * 0.25, q1 = (a + b + d + e) * 0.25, q2 = (b + c + e + f) * 0.25;
  vec3 q3 = (d + e + g + h) * 0.25, q4 = (e + f + h + i) * 0.25;
  float w0 = w(q0) * 0.5, w1 = w(q1) * 0.125, w2 = w(q2) * 0.125, w3 = w(q3) * 0.125, w4 = w(q4) * 0.125;
  fragColor = vec4((q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.0);
}
`;

const UP_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uSrc;
uniform sampler2D uBase;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 fragColor;
vec3 s(float x, float y) { return texture(uSrc, vUv + uTexel * vec2(x, y)).rgb; }
void main() {
  vec3 c = s(0.0, 0.0) * 4.0 + (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, -1.0) + s(0.0, 1.0)) * 2.0
         + s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0);
  fragColor = vec4(texture(uBase, vUv).rgb + c / 16.0 * 0.92, 1.0);
}
`;

const FINAL_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uHDR;
uniform sampler2D uVol;
uniform sampler2D uBloom;
uniform sampler2D uStreak;
uniform vec2 uSun;        // sun position on screen
uniform float uSunFront;
uniform float uExposure;
uniform float uBlack;
uniform float uWhite;
uniform float uFrame;
uniform float uAspect;
in vec2 vUv;
out vec4 fragColor;

float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 aces(vec3 v) {
  const mat3 i = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  v = i * v;
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(o * (a / b), 0.0, 1.0);
}

vec3 volume(vec2 uv) {
  vec2 t = 1.0 / vec2(textureSize(uVol, 0));
  return (texture(uVol, uv + t * vec2(-0.75, -0.25)).rgb + texture(uVol, uv + t * vec2(0.25, -0.75)).rgb
        + texture(uVol, uv + t * vec2(0.75, 0.25)).rgb + texture(uVol, uv + t * vec2(-0.25, 0.75)).rgb) * 0.25;
}

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

void main() {
  vec2 d = vUv - 0.5;
  vec2 ca = d * dot(d, d) * 0.0075;
  vec3 col = vec3(texture(uHDR, vUv - ca).r, texture(uHDR, vUv).g, texture(uHDR, vUv + ca).b);
  col += volume(vUv);
  vec3 bloom = texture(uBloom, vUv).rgb / 5.5;
  col = mix(col, bloom, 0.060);
  col += max(bloom - 1.2, 0.0) * 0.07;

  // anamorphic breath on the brightest lights
  vec3 streak = vec3(0.0);
  for (int i = -14; i <= 14; i++) {
    float x = float(i) / 14.0;
    vec3 s = texture(uStreak, vUv + vec2(x * 0.16, 0.0)).rgb;
    streak += max(s - 3.0, 0.0) * exp(-x * x * 4.0);
  }
  col += streak * vec3(0.55, 0.72, 1.0) * 0.010;

  // lens glare and ghosts when the sun is in frame
  if (uSunFront > 0.5) {
    float vis = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      vis += smoothstep(1.8, 9.0, lum(texture(uHDR, uSun + vec2(cos(a), sin(a) * uAspect) * 0.006).rgb));
    }
    vis /= 8.0;
    float edge = 1.0 - smoothstep(0.45, 0.85, length(uSun - 0.5));
    vis *= edge;
    if (vis > 0.001) {
      vec2 q = (vUv - uSun) * vec2(uAspect, 1.0);
      float r = length(q), a = atan(q.y, q.x);
      col += vec3(1.0, 0.82, 0.55) * vis * (exp(-r * 9.0) * 1.1 + exp(-r * 2.4) * 0.16);
      float rays = pow(abs(sin(a * 7.0 + 0.4)), 24.0) + 0.5 * pow(abs(sin(a * 11.0 - 0.9)), 40.0);
      col += vec3(1.0, 0.9, 0.7) * vis * rays * exp(-r * 6.0) * 0.8;
      vec2 axis = 0.5 - uSun;
      for (int i = 0; i < 4; i++) {
        float k = i == 0 ? 0.55 : i == 1 ? 1.15 : i == 2 ? 1.6 : 2.1;
        vec2 g = (vUv - (uSun + axis * k)) * vec2(uAspect, 1.0);
        float rad = i == 0 ? 0.035 : i == 1 ? 0.07 : i == 2 ? 0.022 : 0.11;
        float disc = smoothstep(rad, rad * 0.86, length(g)) * (0.55 + 0.45 * smoothstep(rad * 0.4, rad, length(g)));
        vec3 tint = i == 0 ? vec3(0.9, 0.55, 0.2) : i == 1 ? vec3(0.2, 0.6, 0.7) : i == 2 ? vec3(0.8, 0.8, 0.5) : vec3(0.35, 0.3, 0.6);
        col += tint * disc * vis * 0.055;
      }
    }
  }

  col *= uExposure * 0.98;
  col = aces(col / 0.80);

  // grade: cool turquoise shadows against warm gold highlights
  float l = lum(col);
  col += vec3(-0.006, 0.010, 0.020) * (1.0 - smoothstep(0.0, 0.42, l)) * smoothstep(0.0, 0.05, l);
  col *= mix(vec3(1.0), vec3(1.035, 1.0, 0.945), smoothstep(0.35, 0.95, l));
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.30);
  col = max(mix(vec3(lum(col)), col, 1.1), 0.0);

  float vr = length(d * vec2(1.05, 1.0)) * 1.35;
  col *= 1.0 - 0.27 * pow(vr, 2.6);
  col = mix(col, vec3(1.0, 0.95, 0.85), uWhite);
  col *= 1.0 - uBlack;

  col = clamp(col, 0.0, 1.0);
  col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
  float n = hash(gl_FragCoord.xy + uFrame * 17.13) + hash(gl_FragCoord.xy * 1.37 + uFrame * 5.71) - 1.0;
  col += n * (1.4 / 255.0) * (1.0 - uBlack);
  fragColor = vec4(col, 1.0);
}
`;

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export function createPipeline({ renderer, scene, waterScene, moteScene, mats, G, water, motes, props, floor, W, H }) {
  const half = THREE.HalfFloatType;
  const target = (w, h, extra = {}) => new THREE.WebGLRenderTarget(w, h, { type: half, depthBuffer: false, ...extra });

  const shadowMap = size => {
    const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.magFilter = depth.minFilter = THREE.LinearFilter;
    return new THREE.WebGLRenderTarget(size, size, { depthTexture: depth });
  };
  const shadowNear = shadowMap(4096), shadowFar = shadowMap(4096);
  G.uShadowNear.value = shadowNear.depthTexture;
  G.uShadowFar.value = shadowFar.depthTexture;

  const sceneDepth = new THREE.DepthTexture(W, H, THREE.FloatType);
  const opaque = target(W, H, { depthBuffer: true, depthTexture: sceneDepth });
  const RW = Math.round(W * 0.75), RH = Math.round(H * 0.75);
  const reflect = target(RW, RH, { depthBuffer: true });
  const comp = target(W, H);
  const accum = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
  const volume = target(W >> 1, H >> 1);
  const downs = [], ups = [];
  for (let i = 0; i < 6; i++) {
    downs.push(target(Math.max(1, W >> (i + 1)), Math.max(1, H >> (i + 1))));
    ups.push(target(Math.max(1, W >> (i + 1)), Math.max(1, H >> (i + 1))));
  }
  const ldr = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false });

  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const pass = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: QUAD_VERT, fragmentShader: frag, uniforms,
    depthTest: false, depthWrite: false, ...extra,
  });
  const u = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));
  const aoPass = pass(AO_FRAG, u({ uColor: opaque.texture, uDepth: sceneDepth, uProj: new THREE.Matrix4(), uInvProj: new THREE.Matrix4(), uSeed: 0 }));
  const accPass = pass(ACC_FRAG, u({ uColor: comp.texture, uWeight: 1 }), {
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true,
  });
  const volPass = pass(VOL_FRAG, { ...G, ...u({ uDepth: sceneDepth, uInvViewProj: new THREE.Matrix4(), uCam: new THREE.Vector3(), uFrame: 0 }) });
  const downPass = pass(DOWN_FRAG, u({ uSrc: null, uTexel: new THREE.Vector2(), uFirst: 0 }));
  const upPass = pass(UP_FRAG, u({ uSrc: null, uBase: null, uTexel: new THREE.Vector2() }));
  const finalPass = pass(FINAL_FRAG, u({
    uHDR: accum.texture, uVol: volume.texture, uBloom: ups[0].texture, uStreak: downs[1].texture,
    uSun: new THREE.Vector2(), uSunFront: 0, uExposure: 1, uBlack: 0, uWhite: 0, uFrame: 0, uAspect: W / H,
  }));

  const draw = (material, rt) => {
    quad.material = material;
    renderer.setRenderTarget(rt);
    renderer.render(quad, quadCam);
  };

  const camera = new THREE.PerspectiveCamera(60, W / H, 0.15, 1800);
  const refCam = new THREE.PerspectiveCamera(60, W / H, 0.15, 1800);
  const sun = new THREE.Vector3(...SUN_DIR);

  // ---------------------------------------------------------------- shadows
  const nearCam = new THREE.OrthographicCamera(-48, 48, 48, -48, 1, 330);
  const farCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1600);
  nearCam.layers.set(LAYER_NEAR);
  farCam.layers.set(LAYER_FAR);
  {
    const centre = new THREE.Vector3(0, 200, -175);
    farCam.position.copy(centre).addScaledVector(sun, 700);
    farCam.up.set(0, 0, -1);
    farCam.lookAt(centre);
    farCam.updateMatrixWorld();
    const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
    for (const x of [-112, 112]) for (const y of [-2, 420]) for (const z of [-412, 76]) {
      const v = new THREE.Vector3(x, y, z).applyMatrix4(farCam.matrixWorldInverse);
      lo.min(v); hi.max(v);
    }
    Object.assign(farCam, { left: lo.x, right: hi.x, bottom: lo.y, top: hi.y });
    farCam.updateProjectionMatrix();
    G.uShadowFarMat.value.copy(BIAS).multiply(farCam.projectionMatrix).multiply(farCam.matrixWorldInverse);
  }

  function renderShadow(cam, rt) {
    scene.overrideMaterial = mats.depth;
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    scene.overrideMaterial = null;
  }

  const lightRight = new THREE.Vector3(), lightUp = new THREE.Vector3(), focus = new THREE.Vector3();
  function aimNear(centre, jx, jy) {
    const dir = sun.clone();
    lightRight.set(1, 0, 0).addScaledVector(dir, -dir.x).normalize();
    lightUp.crossVectors(dir, lightRight).normalize();
    // snap to the texel grid so edges do not crawl
    const texel = 96 / 4096;
    const a = Math.round(centre.dot(lightRight) / texel) * texel;
    const b = Math.round(centre.dot(lightUp) / texel) * texel;
    const c = centre.dot(dir);
    focus.set(0, 0, 0).addScaledVector(lightRight, a).addScaledVector(lightUp, b).addScaledVector(dir, c);
    dir.addScaledVector(lightRight, jx).addScaledVector(lightUp, jy).normalize();
    nearCam.position.copy(focus).addScaledVector(dir, 170);
    nearCam.up.set(0, 0, -1);
    nearCam.lookAt(focus);
    nearCam.updateMatrixWorld();
    G.uShadowNearMat.value.copy(BIAS).multiply(nearCam.projectionMatrix).multiply(nearCam.matrixWorldInverse);
  }

  // ------------------------------------------------------------- environment
  const dummyCube = new THREE.WebGLCubeRenderTarget(4, { type: half });
  for (let f = 0; f < 6; f++) { renderer.setRenderTarget(dummyCube, f); renderer.clear(); }

  function captureEnvironment() {
    G.uUseEnv.value = 0;
    G.uEnvA.value = G.uEnvB.value = dummyCube.texture;
    G.uClip.value = 0;
    G.uTime.value = 20;
    props.update(20);
    const grab = (pos) => {
      const rt = new THREE.WebGLCubeRenderTarget(256, {
        type: half, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      });
      const cube = new THREE.CubeCamera(0.5, 1600, rt);
      cube.position.set(...pos);
      aimNear(new THREE.Vector3(...pos), 0, 0);
      renderShadow(nearCam, shadowNear);
      renderer.autoClear = true;
      cube.update(renderer, scene);
      renderer.autoClear = false;
      return rt.texture;
    };
    renderShadow(farCam, shadowFar);
    const a = grab([0, 22, -84]);
    const b = grab([-6, 52, -262]);
    G.uEnvA.value = a;
    G.uEnvB.value = b;
    G.uUseEnv.value = 1;
  }

  // ------------------------------------------------------------------ frame
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();

  function placeCamera(cam, c, mirror) {
    const m = mirror ? -1 : 1;
    cam.fov = c.fov;
    cam.position.set(c.pos[0], c.pos[1] * m, c.pos[2]);
    fwd.set(c.target[0] - c.pos[0], c.target[1] - c.pos[1], c.target[2] - c.pos[2]).normalize();
    right.crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    up.crossVectors(right, fwd);
    up.applyAxisAngle(fwd, c.roll);
    cam.up.set(up.x, up.y * m, up.z);
    cam.lookAt(c.target[0], c.target[1] * m, c.target[2]);
    cam.updateMatrixWorld();
  }

  function renderSample(frame, s, N, t) {
    const shutter = 0.5 / FPS;
    const sub = (s + 0.5) / N;
    const ts = Math.max(0, t + (sub - 0.5) * shutter);
    const k = s + 1;

    G.uTime.value = ts;
    props.update(ts);
    const c = cameraAt(ts);

    // lens: a small aperture focused a short walk ahead
    const focusDist = 26;
    const lensR = Math.sqrt(halton(k, 5)) * 0.022, lensA = halton(k, 7) * Math.PI * 2;
    const lx = Math.cos(lensA) * lensR, ly = Math.sin(lensA) * lensR;
    placeCamera(camera, c, false);
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(right, lx).addScaledVector(up, ly);
    camera.updateMatrixWorld();
    const proj = H / (2 * Math.tan(c.fov * Math.PI / 360));
    const jx = halton(k, 2) - 0.5 - lx * proj / focusDist;
    const jy = halton(k, 3) - 0.5 + ly * proj / focusDist;
    camera.setViewOffset(W, H, jx, jy, W, H);
    camera.updateProjectionMatrix();

    // soft sun
    const ang = halton(k, 11) * Math.PI * 2, rad = Math.sqrt(halton(k, 13)) * 0.0065;
    camera.getWorldDirection(fwd);
    const centre = camera.position.clone().addScaledVector(fwd, 36);
    aimNear(centre, Math.cos(ang) * rad, Math.sin(ang) * rad);
    renderShadow(nearCam, shadowNear);
    if (s === 0) renderShadow(farCam, shadowFar);

    // reflection in the water
    placeCamera(refCam, c, true);
    refCam.setViewOffset(RW, RH, halton(k, 2) - 0.5, halton(k, 3) - 0.5, RW, RH);
    refCam.updateProjectionMatrix();
    G.uClip.value = 1;
    floor.visible = false;
    renderer.setRenderTarget(reflect);
    renderer.clear();
    renderer.render(scene, refCam);
    floor.visible = true;
    G.uClip.value = 0;

    // the world above and below the surface
    renderer.setRenderTarget(opaque);
    renderer.clear();
    renderer.render(scene, camera);

    // ambient occlusion, then water and dust on top
    aoPass.uniforms.uProj.value.copy(camera.projectionMatrix);
    aoPass.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    aoPass.uniforms.uSeed.value = halton(k, 17);
    draw(aoPass, comp);

    const wu = water;
    wu.uRefl.value = reflect.texture;
    wu.uScene.value = opaque.texture;
    wu.uDepth.value = sceneDepth;
    wu.uRes.value.set(W, H);
    wu.uReflVP.value.multiplyMatrices(refCam.projectionMatrix, refCam.matrixWorldInverse);
    wu.uInvViewProj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    const active = DROPS.filter(d => ts - d.t >= 0 && ts - d.t < 5).slice(-16);
    wu.uDrops.value.forEach((v, i) => {
      const d = active[i];
      if (d) v.set(d.x, d.z, d.t, d.s); else v.set(0, 0, 0, 0);
    });
    renderer.render(waterScene, camera);

    motes.uBoxCenter.value.copy(camera.position).addScaledVector(fwd, 22);
    motes.uProj.value = proj;
    motes.uDepth.value = sceneDepth;
    renderer.render(moteScene, camera);

    accPass.uniforms.uWeight.value = 1 / N;
    draw(accPass, accum);
  }

  function renderFrame(t, N) {
    const frame = Math.round(t * FPS);
    renderer.setRenderTarget(accum);
    renderer.clear();
    for (let s = 0; s < N; s++) renderSample(frame, s, N, t);

    // shafts of light, seen from the frame's central viewpoint
    G.uTime.value = t;
    const c = cameraAt(t);
    camera.clearViewOffset();
    placeCamera(camera, c, false);
    camera.updateProjectionMatrix();
    const vu = volPass.uniforms;
    vu.uInvViewProj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    vu.uCam.value.copy(camera.position);
    vu.uFrame.value = frame % 64;
    draw(volPass, volume);

    // bloom pyramid
    let src = accum;
    for (let i = 0; i < downs.length; i++) {
      downPass.uniforms.uSrc.value = src.texture;
      downPass.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      downPass.uniforms.uFirst.value = i === 0 ? 0.25 : 0;
      draw(downPass, downs[i]);
      src = downs[i];
    }
    let low = downs[downs.length - 1];
    for (let i = downs.length - 2; i >= 0; i--) {
      upPass.uniforms.uSrc.value = low.texture;
      upPass.uniforms.uBase.value = downs[i].texture;
      upPass.uniforms.uTexel.value.set(1 / low.width, 1 / low.height);
      draw(upPass, ups[i]);
      low = ups[i];
    }

    const fu = finalPass.uniforms;
    const s = camera.position.clone().addScaledVector(sun, 500).project(camera);
    camera.getWorldDirection(fwd);
    fu.uSunFront.value = fwd.dot(sun) > 0.2 ? 1 : 0;
    fu.uSun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
    fu.uExposure.value = exposureAt(t);
    const fade = fadeAt(t);
    fu.uBlack.value = fade.black;
    fu.uWhite.value = fade.white;
    fu.uFrame.value = frame % 512;
    draw(finalPass, ldr);
  }

  const pixels = new Uint8Array(W * H * 4);
  function read() {
    renderer.readRenderTargetPixels(ldr, 0, 0, W, H, pixels);
    return pixels;
  }

  return { captureEnvironment, renderFrame, read };
}
