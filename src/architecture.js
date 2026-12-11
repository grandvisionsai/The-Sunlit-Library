// The building: shelf walls, vestibule, portal, nave arcade, sky arches,
// bridges, rotunda, drum, stained-glass dome, floor and furnishings.
import * as THREE from 'three';
import {
  part, merge, box, cyl, sphere, torus, lathe, extrude, archShape, flutedShaft, leaf, instances, mat4,
} from './geo.js';
import { M } from './materials.js';
import { ROTUNDA, NAVE, TIER_H, BAY_W, mulberry32 } from './choreography.js';

export const LAYER_NEAR = 1;
export const LAYER_FAR = 2;

const FLAT = Math.PI / 2;
const flatTorus = (R, tube, x, y, z, mid, rs = 8, ts = 64) =>
  part(new THREE.TorusGeometry(R, tube, rs, ts).rotateX(FLAT).translate(x, y, z), mid);

export function shadows(mesh, near = true, far = true) {
  if (near) mesh.layers.enable(LAYER_NEAR);
  if (far) mesh.layers.enable(LAYER_FAR);
  return mesh;
}

// ------------------------------------------------------------ library bay
function bayModule(detail) {
  const p = [];
  const underCornice = (x, y) => (y > 17 ? 0.72 : 1) * (y < 1.6 ? 0.82 : 1);
  for (const s of [-1, 1]) {
    const x = s * 5.45;
    p.push(part(new THREE.BoxGeometry(1.1, 18.4, 1.2).translate(x, 10, -0.4), M.MARBLE, underCornice));
    p.push(box(0.46, 13.2, 0.08, x, 8.6, 0.22, M.LAPIS));
    p.push(box(0.07, 13.4, 0.1, x - 0.28, 8.6, 0.23, M.GOLD), box(0.07, 13.4, 0.1, x + 0.28, 8.6, 0.23, M.GOLD));
    p.push(box(1.42, 0.3, 1.46, x, 18.6, -0.34, M.GOLD), box(1.24, 0.85, 1.3, x, 17.95, -0.37, M.GOLD, 0.85));
    p.push(box(1.36, 0.7, 1.36, x, 1.15, -0.34, M.MARBLE), box(1.3, 0.14, 1.38, x, 1.57, -0.34, M.GOLD));
    p.push(box(0.2, 13.2, 0.14, s * 4.4, 7.4, -0.07, M.GOLD));
    p.push(box(0.95, 0.32, 0.22, s * 4.58, 14.0, -0.06, M.GOLD));
    p.push(torus(0.58, 0.09, s * 3.75, 17.75, -0.08, M.GOLD, Math.PI * 2, 5, 18));
    if (detail) p.push(sphere(0.24, s * 3.75, 17.75, -0.14, M.LAPIS, 10, 8));
  }
  // balcony
  p.push(box(12, 0.62, 3.0, 0, 0.49, 0, M.MARBLE));
  p.push(box(12, 0.3, 2.3, 0, 0.05, -0.35, M.MARBLE, 0.62));
  p.push(box(12, 0.15, 0.12, 0, 0.74, 1.52, M.GOLD), box(12, 0.2, 0.06, 0, 0.38, 1.51, M.LAPIS));
  p.push(box(12, 0.13, 0.17, 0, 2.02, 1.36, M.GOLD));
  for (let x = -6; x < 5.9; x += 2.4) {
    p.push(box(0.13, 1.25, 0.13, x, 1.4, 1.36, M.GOLD));
    if (detail) p.push(sphere(0.11, x, 2.17, 1.36, M.GOLD, 8, 6));
  }
  if (detail) {
    p.push(box(12, 0.07, 0.1, 0, 0.94, 1.36, M.GOLD));
    for (let i = 1; i < 40; i++) if (i % 8 !== 0) p.push(box(0.05, 1.08, 0.05, -6 + i * 0.3, 1.46, 1.36, M.GOLD));
    for (let x = -5.65; x < 6; x += 0.7) p.push(box(0.3, 0.26, 0.34, x, 0.07, 1.0, M.MARBLE, 0.75));
  }
  // arched frame
  p.push(part(new THREE.ExtrudeGeometry(archShape(-4.9, 4.9, 0.8, 19.4, 4.3, 14), {
    depth: 0.6, curveSegments: detail ? 20 : 10, bevelEnabled: detail,
    bevelSize: 0.07, bevelThickness: 0.07, bevelOffset: -0.07, bevelSegments: 1,
  }).translate(0, 0, -0.7), M.MARBLE, underCornice));
  p.push(torus(4.47, 0.17, 0, 14, -0.08, M.GOLD, Math.PI, 6, detail ? 36 : 18));
  p.push(torus(4.82, 0.07, 0, 14, -0.1, M.GOLD, Math.PI, 5, detail ? 36 : 18));
  p.push(box(0.8, 1.3, 0.5, 0, 18.55, -0.1, M.GOLD));
  // reading lamp
  p.push(sphere(0.2, 0, 15.7, -0.28, M.BAYLAMP, 8, 6), box(0.035, 2.5, 0.035, 0, 17.1, -0.28, M.GOLD));
  // books and shelf edges
  p.push(part(new THREE.PlaneGeometry(8.6, 17.5).translate(0, 9.55, -0.75), M.BOOKS));
  if (detail) for (let k = 1; k < 8; k++) p.push(box(8.6, 0.15, 0.14, 0, 0.8 + k * 2.1875 + 0.075, -0.69, M.WOOD, 0.8));
  // entablature
  p.push(box(12, 0.42, 1.7, 0, 19.55, -0.25, M.MARBLE), box(12, 0.13, 0.1, 0, 19.3, 0.58, M.GOLD));
  p.push(box(12, 0.26, 1.4, 0, 19.88, -0.4, M.MARBLE, 0.85));
  return merge(p);
}

function libraryWalls(scene, mats) {
  const near = bayModule(true), far = bayModule(false);
  const groups = new Map();
  const add = (key, tier, matrix) => {
    const band = tier < 3 ? 0 : tier < 5 ? 1 : tier < 10 ? 2 : 3;
    const k = `${key}:${band}`;
    if (!groups.has(k)) groups.set(k, { band, list: [] });
    groups.get(k).list.push(matrix);
  };
  // nave
  const bays = Math.round((NAVE.z0 - NAVE.z1) / BAY_W);
  for (let tier = 0; tier < NAVE.tiers; tier++) {
    for (let b = 0; b < bays; b++) {
      const z = NAVE.z0 - BAY_W / 2 - b * BAY_W;
      add(`L${b >> 2}`, tier, mat4(-NAVE.halfW, tier * TIER_H - 0.55, z, FLAT));
      add(`R${b >> 2}`, tier, mat4(NAVE.halfW, tier * TIER_H - 0.55, z, -FLAT));
    }
  }
  // rotunda
  const N = 52;
  for (let tier = 0; tier < ROTUNDA.tiers; tier++) {
    for (let k = 0; k < N; k++) {
      const th = (k + 0.5) / N * Math.PI * 2;
      const x = Math.sin(th) * ROTUNDA.r, dz = Math.cos(th) * ROTUNDA.r;
      if (dz > 0 && Math.abs(x) < NAVE.halfW + 1 && tier < 11) continue;
      add(`O${k >> 3}`, tier, mat4(x, tier * TIER_H - 0.55, ROTUNDA.z + dz, th + Math.PI));
    }
  }
  // vestibule
  for (let b = 0; b < 5; b++) {
    const z = 9.5 + BAY_W / 2 + b * BAY_W;
    add('V', 0, mat4(-11, -0.55, z, FLAT));
    add('V', 0, mat4(11, -0.55, z, -FLAT));
  }
  for (const { band, list } of groups.values()) {
    const mesh = instances(band < 2 ? near : far, mats.surface, list);
    scene.add(shadows(mesh, band === 0, false));
  }
}

// ----------------------------------------------------------------- columns
export function columnGeometry() {
  const p = [];
  p.push(box(5.0, 1.45, 5.0, 0, 0.22, 0, M.MARBLE), box(4.6, 0.24, 4.6, 0, 1.06, 0, M.GOLD));
  p.push(lathe([[0, 1.14], [2.35, 1.16], [2.45, 1.4], [2.28, 1.62], [2.02, 1.72], [1.98, 1.96], [2.18, 2.15], [2.08, 2.36], [1.84, 2.46], [1.8, 2.62]], 48, M.MARBLE));
  p.push(flatTorus(2.32, 0.16, 0, 1.4, 0, M.GOLD), flatTorus(2.1, 0.12, 0, 2.2, 0, M.GOLD), flatTorus(1.82, 0.09, 0, 2.66, 0, M.GOLD));
  p.push(flutedShaft(1.78, 1.55, 2.6, 29.4, 24, M.MARBLE));
  p.push(flatTorus(1.82, 0.14, 0, 10.5, 0, M.GOLD), flatTorus(1.78, 0.1, 0, 11.1, 0, M.GOLD));
  p.push(cyl(1.8, 1.8, 0.5, 48, 0, 10.8, 0, M.LAPIS, true));
  p.push(flatTorus(1.6, 0.17, 0, 29.4, 0, M.GOLD));
  p.push(lathe([[1.54, 29.4], [1.6, 30.4], [1.84, 31.6], [2.32, 32.7], [2.55, 33.0], [0, 33.02]], 36, M.GOLD));
  for (let row = 0; row < 2; row++) {
    const h = row ? 2.5 : 1.75;
    for (let i = 0; i < 12; i++) {
      const g = leaf(row ? 0.85 : 0.95, h, row ? 0.95 : 0.75, M.GOLD);
      g.translate(0, (row ? 30.2 : 29.55), row ? 1.72 : 1.66);
      g.rotateY((i + row * 0.5) / 12 * Math.PI * 2);
      p.push(g);
    }
  }
  p.push(box(5.2, 0.45, 5.2, 0, 33.22, 0, M.GOLD), box(4.7, 0.58, 4.7, 0, 33.72, 0, M.MARBLE));
  return merge(p);
}

function arcadeSegment() {
  const p = [];
  const s = new THREE.Shape();
  s.moveTo(-12, 34);
  s.lineTo(-10, 34);
  s.absarc(0, 34, 10, Math.PI, 0, true);
  s.lineTo(12, 34);
  s.lineTo(12, 46.2);
  s.lineTo(-12, 46.2);
  s.closePath();
  p.push(extrude(s, 2.4, M.MARBLE, 0.1, 36).translate(0, 0, -1.2));
  for (const f of [-1, 1]) {
    p.push(torus(10.12, 0.32, 0, 34, f * 1.24, M.GOLD, Math.PI, 8, 64));
    p.push(torus(10.95, 0.12, 0, 34, f * 1.22, M.GOLD, Math.PI, 6, 64));
    for (const sx of [-9, 9]) {
      p.push(torus(1.25, 0.17, sx, 43.4, f * 1.24, M.GOLD, Math.PI * 2, 6, 28));
      p.push(part(new THREE.SphereGeometry(0.85, 20, 12).scale(1, 1, 0.3).translate(sx, 43.4, f * 1.2), M.LAPIS));
    }
    for (let x = -11.6; x < 12; x += 1.0) p.push(box(0.45, 0.45, 0.5, x, 45.95, f * 1.4, M.MARBLE, 0.8));
  }
  p.push(box(24, 0.6, 3.4, 0, 46.5, 0, M.MARBLE), box(24, 0.28, 3.7, 0, 46.92, 0, M.GOLD));
  p.push(box(24, 1.3, 3.0, 0, 47.72, 0, M.ROSE), box(24, 0.5, 3.9, 0, 48.62, 0, M.MARBLE));
  p.push(box(24, 0.16, 4.0, 0, 48.95, 0, M.GOLD));
  return merge(p).rotateY(FLAT);
}

function finial() {
  const p = [box(1.9, 1.5, 1.9, 0, 0.75, 0, M.MARBLE), box(2.2, 0.25, 2.2, 0, 1.6, 0, M.GOLD)];
  const R = 1.55;
  p.push(torus(R, 0.1, 0, 3.4, 0, M.GOLD, Math.PI * 2, 6, 40));
  p.push(part(new THREE.TorusGeometry(R, 0.1, 6, 40).rotateY(FLAT).translate(0, 3.4, 0), M.GOLD));
  p.push(part(new THREE.TorusGeometry(R * 1.02, 0.14, 6, 40).rotateX(FLAT - 0.4).translate(0, 3.4, 0), M.GOLD));
  p.push(sphere(0.55, 0, 3.4, 0, M.GLOBE, 20, 14));
  p.push(cyl(0.12, 0.2, 1.9, 8, 0, 2.4, 0, M.GOLD), cyl(0.0, 0.13, 1.6, 8, 0, 5.7, 0, M.GOLD));
  return merge(p);
}

function lantern() {
  const p = [];
  p.push(cyl(0.07, 0.07, 5.2, 6, 0, 41.4, 0, M.GOLD));
  p.push(lathe([[0, 39.2], [0.35, 39.1], [0.75, 38.8], [0.95, 38.5], [0.85, 38.42]], 12, M.GOLD));
  p.push(sphere(0.56, 0, 37.95, 0, M.LAMP, 14, 10));
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    p.push(box(0.07, 1.3, 0.07, Math.sin(a) * 0.78, 37.9, Math.cos(a) * 0.78, M.GOLD));
  }
  p.push(flatTorus(0.8, 0.09, 0, 38.55, 0, M.GOLD, 6, 24), flatTorus(0.78, 0.09, 0, 37.25, 0, M.GOLD, 6, 24));
  p.push(lathe([[0.8, 37.25], [0.45, 36.9], [0.12, 36.7], [0.1, 36.3], [0, 36.2]], 12, M.GOLD));
  return merge(p);
}

function nave(scene, mats) {
  const colZ = [];
  for (let k = 0; k < 8; k++) colZ.push(-14 - 24 * k);
  const cols = [], tops = [], segs = [], lamps = [];
  for (const x of [-21, 21]) {
    for (const z of colZ) { cols.push(mat4(x, 0, z)); tops.push(mat4(x, 49.0, z)); }
    for (let k = 0; k < 9; k++) { const z = -2 - 24 * k; segs.push(mat4(x, 0, z)); lamps.push(mat4(x, 0, z)); }
  }
  scene.add(shadows(instances(columnGeometry(), mats.twoSided, cols)));
  scene.add(shadows(instances(arcadeSegment(), mats.surface, segs)));
  scene.add(shadows(instances(finial(), mats.surface, tops)));
  scene.add(shadows(instances(lantern(), mats.surface, lamps), false, false));

  // great transverse arches open to the sky
  const parts = [];
  const ring = (z, y) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, 41.8, 0, Math.PI, false);
    s.lineTo(-39.4, 0);
    s.absarc(0, 0, 39.4, Math.PI, 0, true);
    s.closePath();
    parts.push(extrude(s, 2.4, M.MARBLE, 0.15, 64).translate(0, y, z - 1.2));
    parts.push(torus(39.35, 0.42, 0, y, z, M.GOLD, Math.PI, 8, 96));
    parts.push(torus(41.9, 0.3, 0, y, z + 1.2, M.GOLD, Math.PI, 6, 96));
    for (let i = 1; i < 36; i++) {
      const a = i / 36 * Math.PI;
      parts.push(part(new THREE.BoxGeometry(0.9, 0.9, 2.8).rotateZ(a).translate(Math.cos(a) * 40.6, y + Math.sin(a) * 40.6, z), M.GOLD));
    }
    parts.push(cyl(0.12, 0.12, 6, 6, 0, y + 36.4, z, M.GOLD), sphere(1.1, 0, y + 33, z, M.GOLD, 18, 12));
    parts.push(torus(2.0, 0.16, 0, y + 33, z, M.GOLD, Math.PI * 2, 6, 32), flatTorus(2.0, 0.16, 0, y + 33, z, M.GOLD, 6, 32));
  };
  for (const z of [-50, -122, -194]) ring(z, 112);
  for (const z of [-86, -158]) ring(z, 232);
  ring(NAVE.z1 - 1.5, 179);   // the great arch into the rotunda
  ring(NAVE.z1 - 5.5, 177);

  // slender footbridges high across the nave
  for (const [z, y] of [[-74, 82], [-146, 63], [-188, 138], [-34, 164]]) {
    parts.push(box(80, 0.9, 4.4, 0, y, z, M.MARBLE));
    parts.push(part(new THREE.TorusGeometry(40, 0.75, 6, 80, Math.PI).scale(1, 0.23, 1.6).translate(0, y - 9.6, z), M.MARBLE));
    for (const f of [-2.25, 2.25]) {
      parts.push(box(80, 0.22, 0.2, 0, y - 0.1, z + f, M.GOLD), box(80, 0.14, 0.14, 0, y + 1.7, z + f, M.GOLD));
      for (let x = -38; x <= 38; x += 1.9) parts.push(box(0.1, 1.3, 0.1, x, y + 1.05, z + f, M.GOLD));
    }
    for (let x = -34; x <= 34; x += 6.8) {
      const archY = y - 9.6 + Math.sqrt(1 - (x / 40) ** 2) * 9.2;
      if (y - archY > 0.8) parts.push(box(0.35, y - archY, 1.0, x, (y + archY) / 2, z, M.MARBLE));
    }
  }
  // piers where the nave meets the rotunda
  for (const x of [-40.5, 40.5]) {
    parts.push(box(4.2, 400, 4.2, x, 199, NAVE.z1 - 0.5, M.MARBLE));
    for (let y = 19.4; y < 400; y += 20) parts.push(box(5.0, 0.8, 5.0, x, y, NAVE.z1 - 0.5, M.GOLD));
    for (const f of [-1.15, 0, 1.15]) parts.push(box(0.14, 400, 0.14, x + f, 199, NAVE.z1 + 1.65, M.GOLD));
  }
  scene.add(shadows(new THREE.Mesh(merge(parts), mats.surface), false, true));
}

// ------------------------------------------------------- vestibule, portal
function vestibule(scene, mats) {
  const p = [];
  p.push(extrude(archShape(-18, 18, -0.6, 42, 6, 15), 3.0, M.MARBLE, 0.12, 48).translate(0, 0, 6.5));
  for (const z of [9.58, 6.42]) {
    p.push(torus(6.28, 0.28, 0, 15, z, M.GOLD, Math.PI, 8, 72));
    p.push(torus(7.15, 0.14, 0, 15, z, M.GOLD, Math.PI, 6, 72));
    p.push(torus(7.55, 0.07, 0, 15, z, M.GOLD, Math.PI, 5, 72));
    for (const s of [-1, 1]) {
      p.push(box(0.5, 15.4, 0.35, s * 6.28, 7.2, z, M.GOLD), box(0.16, 15.4, 0.2, s * 7.15, 7.2, z, M.GOLD));
      p.push(box(2.2, 0.55, 0.6, s * 6.9, 15.05, z, M.GOLD));
    }
    p.push(box(1.4, 2.0, 0.7, 0, 21.9, z, M.GOLD));
  }
  for (let i = 1; i < 24; i++) {
    const a = i / 24 * Math.PI;
    p.push(sphere(0.2, Math.cos(a) * 6.72, 15 + Math.sin(a) * 6.72, 9.55, M.LAPIS, 10, 8));
  }
  // gilding on the inner faces you pass between
  for (const s of [-1, 1]) {
    p.push(box(0.08, 12.6, 1.5, s * 5.97, 7.3, 8.0, M.LAPIS));
    for (const z of [6.95, 7.2, 8.8, 9.05]) p.push(box(0.12, 15.4, 0.07, s * 5.96, 7.2, z, M.GOLD));
    for (const y of [1.0, 13.6]) p.push(box(0.14, 0.14, 1.64, s * 5.95, y, 8.0, M.GOLD));
    for (let y = 2.4; y < 13; y += 2.1) {
      p.push(torus(0.52, 0.055, 0, 0, 0, M.GOLD, Math.PI * 2, 6, 28).rotateY(FLAT).translate(s * 5.9, y, 8.0));
      p.push(sphere(0.12, s * 5.92, y, 8.0, M.GLOBE, 10, 8));
    }
  }
  for (const z of [6.95, 7.2, 8.8, 9.05]) p.push(torus(5.96, 0.065, 0, 15, z, M.GOLD, Math.PI, 5, 72));
  for (let i = 1; i < 12; i++) {
    const t = i / 12 * Math.PI;
    p.push(sphere(0.17, Math.cos(t) * 5.9, 15 + Math.sin(t) * 5.9, 8.0, M.GLOBE, 10, 8));
  }

  // engaged columns, frieze and roundels
  for (const s of [-1, 1]) {
    const x = s * 8.9;
    p.push(box(2.6, 1.5, 2.2, x, 0.2, 10.4, M.MARBLE), box(2.4, 0.2, 2.1, x, 1.05, 10.4, M.GOLD));
    p.push(flutedShaft(0.9, 0.78, 1.1, 17.6, 20, M.MARBLE, 100, 10).translate(x, 0, 10.4));
    p.push(lathe([[0.78, 17.6], [0.85, 18.2], [1.3, 19.3], [0, 19.32]], 28, M.GOLD).translate(x, 0, 10.4));
    for (let i = 0; i < 10; i++) {
      const g = leaf(0.5, 1.45, 0.55, M.GOLD);
      g.translate(0, 17.7, 0.86);
      g.rotateY(i / 10 * Math.PI * 2);
      p.push(g.translate(x, 0, 10.4));
    }
    p.push(box(2.8, 0.5, 2.3, x, 19.55, 10.4, M.GOLD));
    p.push(torus(1.7, 0.2, s * 9.2, 24.8, 9.7, M.GOLD, Math.PI * 2, 8, 40));
    p.push(part(new THREE.SphereGeometry(1.3, 24, 14).scale(1, 1, 0.28).translate(s * 9.2, 24.8, 9.55), M.LAPIS));
  }
  p.push(box(36, 0.5, 0.8, 0, 28.2, 9.7, M.GOLD), box(36, 1.2, 0.4, 0, 29.1, 9.55, M.LAPIS), box(36, 0.4, 0.9, 0, 29.95, 9.7, M.GOLD));
  for (let x = -17.5; x <= 17.5; x += 0.8) p.push(box(0.36, 0.5, 0.5, x, 27.65, 9.75, M.MARBLE, 0.8));
  scene.add(shadows(new THREE.Mesh(merge(p), mats.surface), true, true));

  // coffered barrel vault
  const v = [];
  v.push(part(new THREE.CylinderGeometry(11.4, 11.4, 62, 64, 1, true, Math.PI / 2, Math.PI).rotateX(FLAT).translate(0, 19.4, 40.4), M.COFFER));
  for (let z = 9.8; z < 72; z += 12) {
    v.push(torus(11.05, 0.35, 0, 19.4, z, M.GOLD, Math.PI, 8, 64));
    v.push(torus(10.7, 0.1, 0, 19.4, z + 0.55, M.GOLD, Math.PI, 5, 64));
  }
  for (const s of [-1, 1]) v.push(box(1.3, 0.55, 62, s * 11.0, 19.45, 40.4, M.GOLD));
  v.push(box(26, 34, 0.6, 0, 16, 71.5, M.MARBLE, 0.6));
  scene.add(new THREE.Mesh(merge(v), mats.twoSided));
}

// ----------------------------------------------------------------- rotunda
function rotunda(scene, mats) {
  const R = ROTUNDA.r, cz = ROTUNDA.z;
  const p = [];
  // cornices
  for (const [y, tube] of [[279.6, 1.5], [310.8, 1.3], [312.6, 0.8]]) p.push(flatTorus(R - 0.8, tube, 0, y, cz, M.GOLD, 8, 220));
  p.push(part(new THREE.CylinderGeometry(R + 0.4, R + 0.4, 33, 160, 1, true).translate(0, 296, cz), M.MARBLE, 0.9));
  for (const y of [59.4, 119.4, 199.4]) p.push(flatTorus(R - 1.4, 0.55, 0, y, cz, M.GOLD, 6, 220));
  for (let i = 0; i < 32; i++) {
    const a = (i + 0.5) / 32 * Math.PI * 2;
    const x = Math.sin(a) * (R - 1.6), z = cz + Math.cos(a) * (R - 1.6);
    p.push(flutedShaft(1.5, 1.3, 281, 307, 16, M.MARBLE, 64, 6).translate(x, 0, z));
    p.push(cyl(2.3, 1.4, 2.4, 16, x, 308.4, z, M.GOLD), cyl(2.0, 2.2, 1.2, 16, x, 281, z, M.GOLD));
    const w = (i) / 32 * Math.PI * 2;
    p.push(part(new THREE.PlaneGeometry(13.5, 27).rotateY(w + Math.PI)
      .translate(Math.sin(w) * (R - 0.5), 295, cz + Math.cos(w) * (R - 0.5)), M.GLASS));
    p.push(part(new THREE.TorusGeometry(6.6, 0.4, 6, 32, Math.PI).rotateY(w)
      .translate(Math.sin(w) * (R - 0.9), 301.8, cz + Math.cos(w) * (R - 0.9)), M.GOLD));
  }
  // dome ribs and rings
  const oc = ROTUNDA.oculus, Y = ROTUNDA.domeY;
  const at = (th, ph, r = R - 0.7) => new THREE.Vector3(
    Math.sin(th) * Math.sin(ph) * r, Y + Math.cos(th) * r, cz + Math.sin(th) * Math.cos(ph) * r);
  for (let i = 0; i < 24; i++) {
    const ph = (i - 0.5) / 24 * Math.PI * 2;
    const pts = [];
    for (let k = 0; k <= 24; k++) pts.push(at(oc + (Math.PI / 2 - oc) * k / 24, ph));
    p.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.72, 6, false), M.GOLD));
  }
  for (const [v, tube] of [[0, 2.1], [0.05, 0.55], [0.47, 0.8], [0.60, 0.8], [0.93, 0.9], [1.0, 1.7]]) {
    const th = oc + (Math.PI / 2 - oc) * v;
    p.push(flatTorus(Math.sin(th) * (R - 0.7), tube, 0, Y + Math.cos(th) * (R - 0.7), cz, M.GOLD, 10, 180));
  }
  // a gilded crown around the open oculus
  for (let i = 0; i < 48; i++) {
    const ph = i / 48 * Math.PI * 2;
    const base = at(oc, ph, R - 1.0);
    const long = i % 2 === 0;
    const g = new THREE.ConeGeometry(long ? 1.1 : 0.7, long ? 10 : 5.5, 6);
    g.translate(0, long ? 5 : 2.75, 0);
    g.rotateX(-FLAT).rotateY(ph);
    p.push(part(g.translate(base.x, base.y, base.z), M.GOLD));
  }
  scene.add(shadows(new THREE.Mesh(merge(p), mats.twoSided), false, false));

  const dome = new THREE.Mesh(part(
    new THREE.SphereGeometry(R, 192, 72, 0, Math.PI * 2, oc, Math.PI / 2 - oc), M.DOME), mats.twoSided);
  dome.position.set(0, Y, cz);
  scene.add(dome);

  // central dais with a small orrery, rising from the water
  const d = [];
  const ax = 8, az = -306;
  d.push(lathe([[0, -0.5], [17, -0.5], [17, 0.25], [15.5, 0.3], [15.5, 0.75], [13.8, 0.8], [13.8, 1.35], [0, 1.4]], 72, M.MARBLE).translate(ax, 0, az));
  for (const [r, y] of [[17, 0.25], [15.5, 0.75], [13.8, 1.35]]) d.push(flatTorus(r, 0.16, ax, y, az, M.GOLD, 6, 96));
  d.push(lathe([[0, 1.4], [3.6, 1.4], [3.2, 2.2], [1.4, 2.8], [1.0, 6.5], [1.7, 7.2], [1.9, 7.6], [0, 7.7]], 32, M.GOLD).translate(ax, 0, az));
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const x = ax + Math.sin(a) * 12, z = az + Math.cos(a) * 12;
    d.push(flutedShaft(0.55, 0.46, 1.4, 11, 14, M.MARBLE, 56, 6).translate(x, 0, z));
    d.push(cyl(0.85, 0.5, 0.8, 12, x, 11.4, z, M.GOLD), sphere(0.5, x, 12.4, z, M.GLOBE, 14, 10));
    d.push(box(1.5, 0.5, 1.5, x, 1.6, z, M.GOLD));
  }
  d.push(flatTorus(12, 0.35, ax, 11.9, az, M.GOLD, 8, 96));
  scene.add(shadows(new THREE.Mesh(merge(d), mats.surface)));
}

// ------------------------------------------------------- floor and plinths
function openBook() {
  const p = [];
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(1.25, 1.75, 16, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) / 1.25 + 0.5;
      const x = s * u * 1.25, y = Math.sin(u * Math.PI * 0.85) * 0.2 + u * 0.05;
      pos.setXYZ(i, x, y, -pos.getY(i));
    }
    g.computeVertexNormals();
    p.push(part(g, M.PAGEGLOW));
    p.push(box(1.32, 0.09, 1.88, s * 0.66, -0.07, 0, M.LAPIS));
    p.push(box(0.07, 0.11, 1.9, s * 1.32, -0.07, 0, M.GOLD));
  }
  p.push(box(0.12, 0.12, 1.9, 0, -0.08, 0, M.GOLD));
  return merge(p);
}

function plinth() {
  const p = [];
  p.push(lathe([[0, -0.5], [1.25, -0.5], [1.25, 0.05], [0.95, 0.15], [0.55, 0.35], [0.42, 1.0], [0.62, 1.25], [0.95, 1.36], [0.95, 1.5], [0, 1.52]], 28, M.MARBLE));
  p.push(flatTorus(1.22, 0.06, 0, 0.05, 0, M.GOLD, 6, 40), flatTorus(0.95, 0.055, 0, 1.43, 0, M.GOLD, 6, 40), flatTorus(0.47, 0.06, 0, 0.75, 0, M.GOLD, 6, 32));
  p.push(openBook().rotateX(0.34).translate(0, 1.86, 0.05));
  p.push(box(0.5, 0.34, 0.9, 0, 1.64, -0.1, M.GOLD));
  return merge(p);
}

function furnishings(scene, mats) {
  const floor = new THREE.Mesh(part(new THREE.PlaneGeometry(240, 500).rotateX(-FLAT).translate(0, -0.5, -175), M.FLOOR), mats.surface);
  floor.userData.floor = true;
  scene.add(floor);

  const spots = [[3.7, 37, -0.5], [-5.2, 17, 0.7], [-6.2, -27, 0.5], [9.0, -60, -0.8], [-10.5, -100, 0.9], [7.5, -150, -0.6], [-8.0, -186, 0.4]];
  scene.add(shadows(instances(plinth(), mats.twoSided, spots.map(([x, z, r]) => mat4(x, 0, z, r)))));

  // stacks of folios on low stones, some just breaking the water
  const rand = mulberry32(11);
  const stacks = [];
  const mids = [M.LAPIS, M.WOOD, M.ROSE, M.WOOD, M.LAPIS];
  for (const [x, z] of [[-4.2, 42], [6.5, 21], [4.8, -12], [-7.5, -48], [5.5, -96], [-4.8, -140], [10, -178], [-10, -216], [14, -250]]) {
    stacks.push(box(1.7, 0.7, 1.7, x, -0.2, z, M.MARBLE));
    let y = 0.15;
    const n = 3 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const w = 0.8 + rand() * 0.45, h = 0.12 + rand() * 0.14, d = 0.6 + rand() * 0.35;
      const rot = rand() * 0.9 - 0.45;
      const cover = new THREE.BoxGeometry(w, h, d).rotateY(rot).translate(x, y + h / 2, z);
      const leaves = new THREE.BoxGeometry(w * 0.96, h * 0.68, d * 1.02).rotateY(rot).translate(x + 0.01, y + h / 2, z);
      const gild = new THREE.BoxGeometry(w * 1.012, h * 0.1, d * 1.012).rotateY(rot).translate(x, y + h * 0.78, z);
      stacks.push(part(cover, mids[i % mids.length]), part(leaves, M.STEP), part(gild, M.GOLD));
      y += h;
    }
  }
  scene.add(shadows(new THREE.Mesh(merge(stacks), mats.surface)));
}

export function buildArchitecture(scene, mats) {
  libraryWalls(scene, mats);
  nave(scene, mats);
  vestibule(scene, mats);
  rotunda(scene, mats);
  furnishings(scene, mats);
}
