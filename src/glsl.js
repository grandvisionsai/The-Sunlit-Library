// Shared GLSL: sunbeam apertures, shadows, atmosphere, water light, environment.

export const COMMON = /* glsl */`
#define PI 3.14159265359
#define TAU 6.28318530718
const vec2 ROT_C = vec2(0.0, -300.0);

uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform sampler2D uNoise;
uniform highp sampler2DShadow uShadowNear;
uniform highp sampler2DShadow uShadowFar;
uniform mat4 uShadowNearMat;
uniform mat4 uShadowFarMat;
uniform float uFogDensity;
uniform float uClip;

float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 hash32(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }

float softBand(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }

// A few great shafts placed along the flight path. Each is given as a point it
// passes through and a radius; like the rest they run parallel to the sun.
float shaftAt(vec2 q, vec2 slope, vec3 a, float r, float soft) {
  return 1.0 - smoothstep(r * (0.62 - soft), r * (1.0 + soft), length(q - (a.xz - slope * a.y)));
}
float heroShafts(vec3 P, float soft) {
  if (P.z > 4.0 || P.z < -215.0) return 0.0;
  vec2 slope = uSunDir.xz / uSunDir.y;
  vec2 q = P.xz - slope * P.y;
  return shaftAt(q, slope, vec3(-9.0, 7.0, -36.0), 3.4, soft)
       + shaftAt(q, slope, vec3(9.0, 16.0, -66.0), 4.4, soft)
       + shaftAt(q, slope, vec3(-11.0, 20.0, -104.0), 5.2, soft)
       + shaftAt(q, slope, vec3(11.0, 9.0, -136.0), 4.0, soft)
       + shaftAt(q, slope, vec3(-3.0, 26.0, -178.0), 6.5, soft);
}

// Parallel sunbeam apertures. The pattern is constant along the sun direction,
// so the same function lights surfaces, dust and the volumetric shafts.
vec3 gobo(vec3 P, float soft) {
  vec2 slope = uSunDir.xz / uSunDir.y;
  vec3 warm = vec3(1.0, 0.93, 0.82);
  if (P.z > 8.5) {
    vec2 q = P.xz - slope * P.y;
    float b = softBand(fract(q.y / 7.5), 0.40, 0.60, 0.012 + soft * 0.06);
    b *= softBand(q.x, -4.5, 5.0, 0.4);
    return warm * b;
  }
  if (length(P.xz - ROT_C) < 101.0) {
    vec2 q = P.xz + slope * (90.0 - P.y) - ROT_C;
    float r = length(q);
    float a = atan(q.x, q.y);
    float core = 1.0 - smoothstep(23.0 - soft * 6.0, 28.0 + soft * 6.0, r);
    core *= 0.5 + 0.5 * smoothstep(0.07, 0.2 + soft, abs(fract(a * 16.0 / TAU) - 0.5));
    core *= 0.65 + 0.35 * smoothstep(0.04, 0.14 + soft, abs(fract(r / 9.0) - 0.5));
    float k = floor(a * 14.0 / TAU + 0.5);
    float fa = abs(fract(a * 14.0 / TAU + 0.5) - 0.5) * TAU / 14.0 * r;
    float ring = softBand(r, 38.0, 72.0, 1.5 + soft * 5.0) * (1.0 - smoothstep(2.8, 4.4 + soft * 4.0, fa));
    float id = mod(k, 4.0);
    vec3 col = id < 0.5 ? vec3(1.0, 0.52, 0.14) : id < 1.5 ? vec3(0.22, 0.55, 1.0)
             : id < 2.5 ? vec3(1.0, 0.26, 0.36) : vec3(0.22, 1.0, 0.70);
    float outer = softBand(r, 80.0, 140.0, 3.0) * softBand(fract(a * 26.0 / TAU), 0.32, 0.62, 0.03 + soft * 0.2);
    return warm * core + col * ring * 0.95 + warm * outer * 0.75;
  }
  vec2 q = P.xz - slope * P.y;
  float cz = (q.y + 4.0) / 17.0;
  float cx = q.x / 15.0 + 0.27;
  float z = softBand(fract(cz), 0.28, 0.66, 0.012 + soft * 0.06);
  z *= 0.7 + 0.3 * smoothstep(0.05, 0.17 + soft, abs(fract(q.y / 1.7) - 0.5));
  float x = softBand(fract(cx), 0.22, 0.74, 0.016 + soft * 0.06);
  float open = step(0.22, hash12(vec2(floor(cx), floor(cz)) + 7.0));
  return warm * (x * z * open + heroShafts(P, soft) * 0.85);
}

float shadowPCF(highp sampler2DShadow m, vec3 sc) {
  vec2 t = 1.0 / vec2(textureSize(m, 0));
  float s = texture(m, vec3(sc.xy + t * vec2(-0.7, -0.35), sc.z));
  s += texture(m, vec3(sc.xy + t * vec2(0.35, -0.7), sc.z));
  s += texture(m, vec3(sc.xy + t * vec2(0.7, 0.35), sc.z));
  s += texture(m, vec3(sc.xy + t * vec2(-0.35, 0.7), sc.z));
  return s * 0.25;
}

float sunShadow(vec3 P) {
  vec3 sc = (uShadowNearMat * vec4(P, 1.0)).xyz;
  if (all(greaterThan(sc, vec3(0.004))) && all(lessThan(sc, vec3(0.996))))
    return shadowPCF(uShadowNear, vec3(sc.xy, sc.z - 0.00025));
  sc = (uShadowFarMat * vec4(P, 1.0)).xyz;
  if (all(greaterThan(sc.xy, vec2(0.002))) && all(lessThan(sc.xy, vec2(0.998))) && sc.z < 1.0)
    return shadowPCF(uShadowFar, vec3(sc.xy, sc.z - 0.0005));
  return 1.0;
}

vec3 fogColor(vec3 dir) {
  vec3 c = mix(vec3(0.50, 0.55, 0.57), vec3(0.70, 0.80, 0.94), smoothstep(-0.05, 0.75, dir.y));
  vec3 flat3 = normalize(vec3(dir.x, dir.y * 0.4, dir.z));
  float h = max(dot(flat3, normalize(vec3(uSunDir.x, 0.22, uSunDir.z))), 0.0);
  c = mix(c, vec3(1.16, 0.84, 0.46), pow(h, 3.0) * 0.86);
  c += vec3(1.0, 0.76, 0.46) * pow(max(dot(dir, uSunDir), 0.0), 6.0) * 0.55;
  return c * 0.70;
}

// haze that thins with height, so the dome stays crisp above a luminous floor
vec3 applyFog(vec3 col, vec3 P) {
  vec3 v = P - cameraPosition;
  float d = length(v);
  const float H = 140.0;
  float y0 = max(cameraPosition.y, 0.0), y1 = max(P.y, 0.0);
  float dy = (y1 - y0) / H;
  float k = abs(dy) < 1e-3 ? exp(-y0 / H) : (exp(-y0 / H) - exp(-y1 / H)) / dy;
  float T = exp(-uFogDensity * max(d - 34.0, 0.0) * k);
  return col * T + fogColor(v / max(d, 1e-3)) * (1.0 - T);
}

vec3 ambientLight(vec3 P, vec3 N) {
  vec3 sky = vec3(0.40, 0.58, 0.98) * 0.64;
  vec3 side = vec3(0.90, 0.69, 0.47) * 0.42;
  vec3 ground = vec3(0.24, 0.62, 0.60) * 0.40;
  vec3 c = mix(side, sky, clamp(N.y, 0.0, 1.0));
  ground = mix(ground, vec3(0.92, 0.76, 0.58) * 0.40, smoothstep(2.0, 26.0, P.y));
  c = mix(c, ground, clamp(-N.y, 0.0, 1.0));
  c *= mix(0.84, 1.28, smoothstep(0.0, 260.0, P.y));
  c *= mix(1.0, 0.2, smoothstep(6.5, 14.0, P.z));
  return c;
}

// tileable water caustic
float caustic(vec2 p, float t) {
  vec2 q = mod(p * TAU, TAU) - 250.0;
  vec2 i = q;
  float c = 1.0;
  const float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(q.x / (sin(i.x + tt) / inten), q.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.4);
}
`;

export const ENV = /* glsl */`
uniform samplerCube uEnvA;
uniform samplerCube uEnvB;
uniform float uUseEnv;

vec3 analyticEnv(vec3 R) {
  vec3 c = mix(vec3(0.70, 0.50, 0.28), vec3(0.80, 1.0, 1.4), smoothstep(0.05, 0.85, R.y));
  c = mix(c, vec3(0.10, 0.34, 0.36), smoothstep(0.0, -0.6, R.y));
  float a = atan(R.x, R.z);
  c += vec3(2.0, 1.5, 0.9) * pow(max(sin(a * 7.0), 0.0), 20.0) * softBand(R.y, 0.0, 0.42, 0.12);
  c += vec3(12.0, 9.0, 5.5) * pow(max(dot(R, uSunDir), 0.0), 90.0);
  return c;
}

vec3 envLight(vec3 R, float rough, vec3 P) {
  if (uUseEnv < 0.5) return analyticEnv(R);
  float lod = rough * 8.0;
  float w = smoothstep(-165.0, -235.0, P.z);
  vec3 e = mix(textureLod(uEnvA, R, lod).rgb, textureLod(uEnvB, R, lod).rgb, w);
  e += vec3(9.0, 7.0, 4.2) * pow(max(dot(R, uSunDir), 0.0), 160.0);
  float a = atan(R.x, R.z);
  e += vec3(0.9, 0.68, 0.38) * pow(max(sin(a * 7.0), 0.0), 24.0) * softBand(R.y, 0.02, 0.4, 0.12);
  return e;
}
`;

export const SKY_FN = /* glsl */`
vec3 skyColor(vec3 d) {
  float y = d.y;
  vec3 c = mix(vec3(0.55, 0.76, 1.05), vec3(0.055, 0.21, 0.70), pow(clamp(y, 0.0, 1.0), 0.45));
  c = mix(c, vec3(0.9, 0.86, 0.8), smoothstep(0.12, -0.05, y));
  float s = max(dot(d, uSunDir), 0.0);
  vec2 uv = d.xz / (max(y, 0.0) + 0.28);
  vec2 wind = vec2(uTime * 0.0045, uTime * 0.0021);
  float warp = texture(uNoise, uv * 0.55 + wind).g;
  vec2 cuv = uv * 1.05 + warp * 0.42 + wind * 1.7;
  float n = texture(uNoise, cuv).r + (texture(uNoise, cuv * 3.1 - wind * 3.0).r - 0.5) * 0.40;
  float n2 = texture(uNoise, cuv + uSunDir.xz * 0.045).r + (texture(uNoise, (cuv + uSunDir.xz * 0.045) * 3.1 - wind * 3.0).r - 0.5) * 0.40;
  float cover = smoothstep(0.46, 0.60, n);
  float lit = clamp(0.55 + (n - n2) * 5.5, 0.0, 1.0);
  vec3 cloud = mix(vec3(0.36, 0.45, 0.70), vec3(1.30, 1.16, 0.98), lit);
  cloud += vec3(1.5, 1.1, 0.65) * pow(s, 14.0) * (1.0 - cover * 0.55);
  c = mix(c, cloud, cover * smoothstep(-0.02, 0.1, y));
  c += vec3(1.0, 0.82, 0.55) * (pow(s, 60.0) * 0.55 + pow(s, 600.0) * 2.5);
  c += vec3(45.0, 38.0, 28.0) * smoothstep(0.99980, 0.99994, s) * (1.0 - cover * 0.6);
  return c;
}
`;
