// Procedural geometry helpers. Every part carries `mid` (material) and `ao`.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function part(geo, mid, ao = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('mid', new THREE.Float32BufferAttribute(new Float32Array(n).fill(mid), 1));
  const a = new Float32Array(n);
  if (typeof ao === 'function') {
    const p = g.attributes.position;
    for (let i = 0; i < n; i++) a[i] = ao(p.getX(i), p.getY(i), p.getZ(i));
  } else a.fill(ao);
  g.setAttribute('ao', new THREE.Float32BufferAttribute(a, 1));
  for (const k of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv', 'mid', 'ao'].includes(k)) g.deleteAttribute(k);
  }
  g.clearGroups();
  return g;
}

export function merge(parts) {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('mergeGeometries failed');
  g.computeBoundingSphere();
  return g;
}

export const box = (w, h, d, x, y, z, mid, ao = 1) =>
  part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), mid, ao);

export const cyl = (rt, rb, h, seg, x, y, z, mid, open = false) =>
  part(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).translate(x, y, z), mid);

export const sphere = (r, x, y, z, mid, ws = 16, hs = 12) =>
  part(new THREE.SphereGeometry(r, ws, hs).translate(x, y, z), mid);

export const torus = (R, tube, x, y, z, mid, arc = Math.PI * 2, rs = 8, ts = 48) =>
  part(new THREE.TorusGeometry(R, tube, rs, ts, arc).translate(x, y, z), mid);

export const lathe = (profile, seg, mid) =>
  part(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), seg), mid);

export function extrude(shape, depth, mid, bevel = 0.05, curve = 20) {
  return part(new THREE.ExtrudeGeometry(shape, {
    depth, curveSegments: curve,
    bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 1,
  }), mid);
}

// A rectangle (x0..x1, y0..y1) with an arched doorway cut from its lower edge.
export function archShape(x0, x1, y0, y1, half, spring) {
  const s = new THREE.Shape();
  s.moveTo(x0, y0);
  s.lineTo(-half, y0);
  s.lineTo(-half, spring);
  s.absarc(0, spring, half, Math.PI, 0, true);
  s.lineTo(half, y0);
  s.lineTo(x1, y0);
  s.lineTo(x1, y1);
  s.lineTo(x0, y1);
  s.closePath();
  return s;
}

// Fluted, gently swelling column shaft.
export function flutedShaft(r0, r1, y0, y1, flutes, mid, radial = 144, rows = 14) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const R = r0 + (r1 - r0) * v + Math.sin(v * Math.PI) * r0 * 0.035;
    for (let i = 0; i <= radial; i++) {
      const a = i / radial * Math.PI * 2;
      const f = Math.abs(Math.sin(a * flutes * 0.5));
      const r = R * (1 - 0.075 * Math.pow(f, 0.55));
      pos.push(Math.sin(a) * r, y0 + (y1 - y0) * v, Math.cos(a) * r);
      uv.push(i / radial, v);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < radial; i++) {
    const a = j * (radial + 1) + i, b = a + radial + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return part(g, mid);
}

// An acanthus-like leaf that curls outward at the tip.
export function leaf(w, h, curl, mid) {
  const g = new THREE.PlaneGeometry(w, h, 4, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) / h + 0.5;
    const taper = Math.sin(Math.min(1, y * 0.86 + 0.14) * Math.PI) * 0.75 + 0.25;
    const serr = 1 + 0.18 * Math.sin(y * 22);
    p.setXYZ(i, x * taper * serr, y * h - curl * Math.pow(y, 6) * 0.35, curl * Math.pow(y, 3) - Math.abs(x) * 0.35);
  }
  g.computeVertexNormals();
  return part(g, mid);
}

// A flat circular band with rectangular section, lying in the XZ plane.
export function band(R, width, height, mid, seg = 220) {
  const hw = height / 2, ri = R - width, b = Math.min(width, height) * 0.18;
  const prof = [
    [ri + b, -hw], [R - b, -hw], [R, -hw + b], [R, hw - b], [R - b, hw], [ri + b, hw], [ri, hw - b], [ri, -hw + b], [ri + b, -hw],
  ];
  // lathe each face separately so edges stay crisp
  const faces = [];
  for (let i = 0; i < prof.length - 1; i++) {
    faces.push(part(new THREE.LatheGeometry([new THREE.Vector2(...prof[i]), new THREE.Vector2(...prof[i + 1])], seg), mid));
  }
  return merge(faces);
}

export function instances(geometry, material, matrices) {
  const m = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((mat, i) => m.setMatrixAt(i, mat));
  m.instanceMatrix.needsUpdate = true;
  m.computeBoundingSphere();
  return m;
}

export function mat4(x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry),
    new THREE.Vector3(sx, sy, sz));
}
