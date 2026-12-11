import * as THREE from 'three';
import { SUN_DIR, FPS } from './choreography.js';
import { noiseTexture } from './textures.js';
import { createMaterials } from './materials.js';
import { buildArchitecture } from './architecture.js';
import { buildProps } from './props.js';
import { buildParticles } from './particles.js';
import { buildSky, buildWater } from './water.js';
import { createPipeline } from './pipeline.js';

const q = new URLSearchParams(location.search);
const mode = q.get('mode') || 'still';
const W = +(q.get('w') || 1280), H = +(q.get('h') || 720), SAMPLES = +(q.get('samples') || 6);

const post = (path, body) => fetch(path, { method: 'POST', body });
const log = (...a) => post('/log', a.map(String).join(' '));
for (const level of ['error', 'warn']) {
  const original = console[level].bind(console);
  console[level] = (...a) => { original(...a); log(level.toUpperCase(), ...a.map(x => String(x).slice(0, 6000))); };
}
addEventListener('error', e => post('/error', `${e.message} @ ${e.filename}:${e.lineno}`));
addEventListener('unhandledrejection', e => post('/error', String(e.reason?.stack || e.reason)));

async function run() {
  const t0 = performance.now();
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.autoClear = false;
  document.body.appendChild(renderer.domElement);
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  log('GPU:', info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown');

  const G = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(...SUN_DIR) },
    uSunColor: { value: new THREE.Vector3(1.0, 0.80, 0.53).multiplyScalar(6.2) },
    uNoise: { value: noiseTexture() },
    uShadowNear: { value: null }, uShadowFar: { value: null },
    uShadowNearMat: { value: new THREE.Matrix4() }, uShadowFarMat: { value: new THREE.Matrix4() },
    uEnvA: { value: null }, uEnvB: { value: null }, uUseEnv: { value: 0 },
    uFogDensity: { value: 0.0017 },
    uClip: { value: 0 },
  };

  const scene = new THREE.Scene(), waterScene = new THREE.Scene(), moteScene = new THREE.Scene();
  const mats = createMaterials(G);
  buildArchitecture(scene, mats);
  const props = buildProps(scene, mats);
  const motes = buildParticles(scene, moteScene, G);
  buildSky(scene, G);
  const water = buildWater(waterScene, G);
  const floor = scene.children.find(o => o.userData.floor);

  let tris = 0;
  scene.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
    tris += n * (o.isInstancedMesh ? o.count : g.instanceCount > 0 && g.instanceCount !== Infinity ? g.instanceCount : 1);
  });
  log(`scene built: ${(tris / 1e6).toFixed(2)}M triangles in ${((performance.now() - t0) / 1000).toFixed(1)}s`);

  const pipeline = createPipeline({ renderer, scene, waterScene, moteScene, mats, G, water, motes, props, floor, W, H });
  pipeline.captureEnvironment();
  log(`environment captured at ${((performance.now() - t0) / 1000).toFixed(1)}s, gl error ${gl.getError()}`);

  if (mode === 'still') {
    for (const t of (q.get('times') || '10').split(',').map(Number)) {
      const a = performance.now();
      pipeline.renderFrame(t, SAMPLES);
      const px = pipeline.read();
      const ms = (performance.now() - a).toFixed(0);
      await post(`/still?name=t${t.toFixed(2).padStart(6, '0')}&w=${W}&h=${H}`, px.slice());
      log(`t=${t}: ${ms} ms, gl error ${gl.getError()}`);
    }
  } else {
    const first = +(q.get('first') || 0), last = +(q.get('last') || 64 * FPS);
    for (let f = first; f < last; f++) {
      pipeline.renderFrame(f / FPS, SAMPLES);
      await post(`/frame?w=${W}&h=${H}`, pipeline.read().slice());
    }
  }
  await post('/done', '');
}

run().catch(e => post('/error', e.stack || String(e)));
