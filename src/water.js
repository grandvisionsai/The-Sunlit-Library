// Sky with drifting clouds, and the ankle-deep turquoise water.
import * as THREE from 'three';
import { COMMON, SKY_FN } from './glsl.js';

const SKY_VERT = /* glsl */`
out vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
  gl_Position = p.xyww;
  gl_Position.z *= 0.999999;
}
`;
const SKY_FRAG = /* glsl */`
precision highp float;
${COMMON}
${SKY_FN}
in vec3 vDir;
out vec4 fragColor;
void main() {
  vec3 d = normalize(vDir);
  fragColor = vec4(skyColor(d), 1.0);
}
`;

export function buildSky(scene, G) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: G, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    side: THREE.BackSide, depthWrite: false,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 10;     // drawn last, only where nothing else is
  scene.add(sky);
  return sky;
}

const WATER_VERT = /* glsl */`
out vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const WATER_FRAG = /* glsl */`
precision highp float;
${COMMON}
uniform sampler2D uRefl;
uniform sampler2D uScene;
uniform sampler2D uDepth;
uniform mat4 uReflVP;
uniform mat4 uInvViewProj;
uniform vec2 uRes;
uniform vec4 uDrops[16];
in vec3 vW;
out vec4 fragColor;

vec2 waveGrad(vec2 p, vec2 dir, float freq, float amp, float speed) {
  return dir * cos(dot(p, dir) * freq + uTime * speed) * amp * freq;
}
vec2 noiseGrad(vec2 uv) {
  const float e = 1.0 / 256.0;
  float h = texture(uNoise, uv).r;
  return vec2(texture(uNoise, uv + vec2(e, 0.0)).r - h, texture(uNoise, uv + vec2(0.0, e)).r - h);
}

vec3 worldAt(vec2 uv, float z) {
  vec4 w = uInvViewProj * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  return w.xyz / w.w;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float sceneZ = texture(uDepth, uv).r;
  if (sceneZ < gl_FragCoord.z) discard;

  vec2 p = vW.xz;
  vec3 toCam = cameraPosition - vW;
  float dist = length(toCam);
  vec3 V = toCam / dist;

  vec2 g = vec2(0.0);
  g += waveGrad(p, vec2(0.80, 0.60), 1.7, 0.0042, 1.1);
  g += waveGrad(p, vec2(-0.50, 0.87), 2.9, 0.0023, 1.5);
  g += waveGrad(p, vec2(0.17, -0.98), 4.7, 0.0011, 2.1);
  g += noiseGrad(p * 0.052 + vec2(uTime * 0.006, uTime * 0.004)) * 0.34;
  g += noiseGrad(p * 0.13 - vec2(uTime * 0.011, -uTime * 0.008)) * 0.17;
  for (int i = 0; i < 16; i++) {
    float age = uTime - uDrops[i].z;
    if (uDrops[i].w <= 0.0 || age < 0.0 || age > 5.0) continue;
    vec2 d = p - uDrops[i].xy;
    float r = length(d) + 1e-4;
    float x = r - age * 1.25;
    float env = exp(-x * x * 5.0) * exp(-age * 0.85) * uDrops[i].w * smoothstep(0.0, 0.12, age);
    g += d / r * cos(x * 15.0) * env * 0.22;
    float x2 = r - age * 0.62;
    g += d / r * cos(x2 * 20.0) * exp(-x2 * x2 * 12.0) * exp(-age * 1.3) * uDrops[i].w * 0.10;
  }
  g *= 1.0 / (1.0 + dist * 0.018);
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));

  float NoV = max(dot(N, V), 0.001);
  float F = 0.075 + 0.925 * pow(1.0 - NoV, 3.5);

  vec4 rc = uReflVP * vec4(vW, 1.0);
  vec2 ruvR = rc.xy / rc.w * 0.5 + 0.5;
  vec2 wob = N.xz * 0.11 / (1.0 + dist * 0.045);
  vec3 refl = texture(uRefl, clamp(ruvR + wob, vec2(0.001), vec2(0.999))).rgb;

  // look down through the surface to the inlaid floor
  vec2 tuv = uv + N.xz * 0.12 / (1.0 + dist * 0.2);
  float tz = texture(uDepth, tuv).r;
  if (tz < gl_FragCoord.z) { tuv = uv; tz = sceneZ; }
  vec3 below = texture(uScene, tuv).rgb;
  vec3 wp = worldAt(tuv, tz);
  float len = clamp(distance(wp, vW), 0.0, 7.0);
  float sh = sunShadow(vW);
  vec3 beam = gobo(vW, 0.03);
  vec3 T = exp(-vec3(1.15, 0.105, 0.125) * len);
  vec3 scatter = vec3(0.002, 0.130, 0.145) * (0.55 + sh * dot(beam, vec3(0.8)));
  scatter *= mix(1.0, 0.3, smoothstep(6.5, 14.0, vW.z));
  vec3 refr = below * T * vec3(0.82, 1.0, 0.98) + scatter * (1.0 - exp(-len * 0.6));

  vec3 col = mix(refr, refl * vec3(0.88, 0.98, 0.99), F);

  // meniscus where marble meets the surface
  float submerged = max(0.0, -wp.y);
  col += vec3(0.20, 0.55, 0.52) * (1.0 - smoothstep(0.0, 0.07, submerged)) * 0.35 / (1.0 + dist * 0.05);

  // sun glitter
  vec3 R = reflect(-V, N);
  float s = pow(max(dot(R, uSunDir), 0.0), 900.0);
  col += uSunColor * s * 30.0 * sh;
  vec3 H = normalize(V + uSunDir);
  col += uSunColor * pow(max(dot(N, H), 0.0), 2200.0) * 5.0 * sh * beam;

  fragColor = vec4(col, 1.0);
}
`;

export function buildWater(waterScene, G) {
  const uniforms = {
    uRefl: { value: null }, uScene: { value: null }, uDepth: { value: null },
    uReflVP: { value: new THREE.Matrix4() }, uInvViewProj: { value: new THREE.Matrix4() },
    uRes: { value: new THREE.Vector2() },
    uDrops: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 500).rotateX(-Math.PI / 2).translate(0, 0, -175),
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { ...G, ...uniforms },
      vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, depthTest: false, depthWrite: false,
    }));
  mesh.frustumCulled = false;
  waterScene.add(mesh);
  return uniforms;
}
