// Spiral staircases and the great golden astrolabes.
import * as THREE from 'three';
import { part, merge, box, cyl, sphere, torus, lathe, band, instances, mat4 } from './geo.js';
import { M } from './materials.js';
import { STAIRS, ASTROLABES, mulberry32 } from './choreography.js';
import { shadows } from './architecture.js';

const FLAT = Math.PI / 2;

// ------------------------------------------------------------- staircases
function stepGeometry(r, dA) {
  const s = new THREE.Shape();
  const r0 = 0.62;
  s.moveTo(r0, 0);
  s.lineTo(r, 0);
  s.absarc(0, 0, r, 0, dA * 1.12, false);
  s.lineTo(Math.cos(dA * 1.12) * r0, Math.sin(dA * 1.12) * r0);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false, curveSegments: 4 });
  g.rotateX(FLAT).translate(0, 0.14, 0); // shape x,y -> world x,z
  const parts = [part(g, M.STEP)];
  // gilded nosing along the outer edge
  const nose = new THREE.TorusGeometry(r, 0.05, 4, 6, dA * 1.12).rotateX(FLAT).translate(0, 0.14, 0);
  parts.push(part(nose, M.GOLD));
  return merge(parts);
}

function ribbon(radiusIn, radiusOut, yOffset, h, turnsAngle, dir, phase, mid, seg) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const a = phase + dir * turnsAngle * u;
    const y = h * u + yOffset;
    const c = Math.cos(a), s = Math.sin(a);
    pos.push(c * radiusIn, y, s * radiusIn, c * radiusOut, y, s * radiusOut);
    const turns = u * turnsAngle / (Math.PI * 2);
    uv.push(turns, 0, turns, 1);
  }
  for (let i = 0; i < seg; i++) {
    const k = i * 2;
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return part(g, mid);
}

function wall(radius, y0, y1, h, turnsAngle, dir, phase, mid, seg) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const a = phase + dir * turnsAngle * u;
    const c = Math.cos(a) * radius, s = Math.sin(a) * radius;
    pos.push(c, h * u + y0, s, c, h * u + y1, s);
    uv.push(u * 40, 0, u * 40, 1);
  }
  for (let i = 0; i < seg; i++) {
    const k = i * 2;
    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return part(g, mid);
}

function helix(radius, yOffset, h, turnsAngle, dir, phase, tube, mid, seg) {
  const pts = [];
  for (let i = 0; i <= seg / 3; i++) {
    const u = i / (seg / 3);
    const a = phase + dir * turnsAngle * u;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, h * u + yOffset, Math.sin(a) * radius));
  }
  return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, tube, 6, false), mid);
}

function staircase(scene, mats, st) {
  const rise = 0.42, steps = Math.round(st.h / rise), dA = 14 * Math.PI / 180;
  const total = steps * dA;
  const r = st.r;
  const step = stepGeometry(r, dA);
  // (rise of 0.42 m keeps the turns open enough to read as a spiral from below)
  const baluster = merge([
    box(0.07, 1.12, 0.07, 0, 0.7, 0, M.STEP),
    sphere(0.08, 0, 0.72, 0, M.GOLD, 6, 4),
  ]);
  const stepM = [], balM = [];
  for (let i = 0; i < steps; i++) {
    const a = st.phase + st.dir * i * dA;
    const y = i * rise - 0.4;
    const ry = st.dir > 0 ? -a : -a + dA * 1.12;
    stepM.push(mat4(st.x, y, st.z, ry));
    const am = a + st.dir * dA * 0.5;
    balM.push(mat4(st.x + Math.cos(am) * (r - 0.12), y + 0.14, st.z + Math.sin(am) * (r - 0.12), -am));
  }
  scene.add(shadows(instances(step, mats.twoSided, stepM)));
  scene.add(shadows(instances(baluster, mats.surface, balM)));

  const seg = steps * 2;
  const p = [];
  p.push(ribbon(0.6, r - 0.06, -0.72, st.h, total, st.dir, st.phase, M.SOFFIT, seg));       // smooth soffit
  p.push(wall(r, -1.18, -0.34, st.h, total, st.dir, st.phase, M.STEP, seg));              // outer stringer
  p.push(helix(r + 0.02, -1.19, st.h, total, st.dir, st.phase, 0.15, M.GOLD, seg));
  p.push(helix(r + 0.02, -0.34, st.h, total, st.dir, st.phase, 0.11, M.GOLD, seg));
  p.push(helix(r - 0.12, 1.1, st.h, total, st.dir, st.phase, 0.095, M.GOLD, seg));        // handrail
  // central shaft with gilded collars
  p.push(cyl(0.66, 0.66, st.h + 2, 24, 0, st.h / 2, 0, M.MARBLE));
  for (let y = 0.2; y < st.h; y += 7.2) p.push(cyl(0.82, 0.82, 0.35, 24, 0, y, 0, M.GOLD));
  p.push(lathe([[0, st.h + 0.9], [0.9, st.h + 1.0], [0.55, st.h + 1.8], [0.9, st.h + 2.4], [0.0, st.h + 3.4]], 24, M.GOLD));
  p.push(sphere(0.7, 0, st.h + 4.1, 0, M.GLOBE, 18, 12));
  // landing at the top
  p.push(cyl(r + 0.8, r + 0.5, 0.5, 48, 0, st.h - 0.55, 0, M.STEP));
  p.push(torus(r + 0.8, 0.12, 0, 0, 0, M.GOLD, Math.PI * 2, 6, 64).rotateX(FLAT).translate(0, st.h - 0.3, 0));
  // base roundel in the water
  p.push(cyl(r + 0.6, r + 0.8, 0.55, 48, 0, -0.38, 0, M.MARBLE));
  const mesh = new THREE.Mesh(merge(p), mats.twoSided);
  mesh.position.set(st.x, 0, st.z);
  scene.add(shadows(mesh));
}

// -------------------------------------------------------------- astrolabes
function ringWithStuds(R, width, height, studs, mats) {
  const p = [band(R, width, height, M.ENGRAVED)];
  p.push(part(new THREE.TorusGeometry(R - width * 0.5, height * 0.17, 6, 220).rotateX(FLAT).translate(0, height * 0.5, 0), M.GOLD));
  p.push(part(new THREE.TorusGeometry(R - width * 0.5, height * 0.17, 6, 220).rotateX(FLAT).translate(0, -height * 0.5, 0), M.GOLD));
  for (let i = 0; i < studs; i++) {
    const a = i / studs * Math.PI * 2;
    p.push(sphere(height * 0.52, Math.cos(a) * (R + height * 0.15), 0, Math.sin(a) * (R + height * 0.15), M.GOLD, 10, 8));
  }
  return new THREE.Mesh(merge(p), mats.surface);
}

function astrolabe(scene, mats, spec) {
  const R = spec.r;
  const rand = mulberry32(spec.seed * 101);
  const root = new THREE.Group();
  root.position.set(...spec.p);
  const spinners = [];

  const add = (mesh, parent = root) => { shadows(mesh); parent.add(mesh); return mesh; };
  const pivot = (parent = root) => { const g = new THREE.Group(); parent.add(g); return g; };
  const spin = (obj, axis, speed, phase) => spinners.push({ obj, axis, speed, phase });

  // fixed meridian, slowly precessing
  const meridian = pivot();
  const m = ringWithStuds(R, R * 0.07, R * 0.028, 24, mats);
  m.rotation.x = FLAT;
  add(m, meridian);
  spin(meridian, 'y', 0.035, 0.5 + spec.seed);

  const ringSpecs = [
    // radius, width, tilt x, tilt z, axis, speed
    [0.885, 0.095, 0.41, 0.0, 'y', 0.11],
    [0.76, 0.055, 1.25, 0.25, 'y', -0.16],
    [0.645, 0.048, 0.2, 1.35, 'x', 0.13],
    [0.535, 0.045, -0.7, 0.5, 'y', 0.24],
    [0.41, 0.04, 1.0, -0.8, 'z', -0.28],
  ];
  ringSpecs.forEach(([rr, w, tx, tz, axis, speed], i) => {
    const g = pivot();
    const ring = ringWithStuds(R * rr, R * w, R * 0.02, i % 2 === 0 ? 36 : 12, mats);
    ring.rotation.set(tx, 0, tz);
    add(ring, g);
    spin(g, axis, speed, rand() * 6.28);
  });

  // polar axis with finials
  const ax = [];
  ax.push(cyl(R * 0.012, R * 0.012, R * 2.15, 12, 0, 0, 0, M.GOLD));
  for (const s of [-1, 1]) {
    ax.push(sphere(R * 0.05, 0, s * R * 1.08, 0, M.GOLD, 20, 14));
    ax.push(cyl(s > 0 ? 0 : R * 0.03, s > 0 ? R * 0.03 : 0, R * 0.14, 10, 0, s * R * 1.17, 0, M.GOLD));
    ax.push(torus(R * 0.07, R * 0.009, 0, s * R * 1.08, 0, M.GOLD, Math.PI * 2, 6, 40));
  }
  add(new THREE.Mesh(merge(ax), mats.surface));

  // celestial globe at the heart
  const globe = add(new THREE.Mesh(part(new THREE.SphereGeometry(R * 0.17, 64, 40), M.GLOBE), mats.surface));
  spin(globe, 'y', 0.18, 0);
  const halo = pivot();
  for (let i = 0; i < 2; i++) {
    const t = new THREE.Mesh(part(new THREE.TorusGeometry(R * (0.215 + i * 0.025), R * 0.006, 6, 120), M.GOLD), mats.surface);
    t.rotation.x = FLAT + (i ? 0.3 : -0.2);
    add(t, halo);
  }
  spin(halo, 'y', -0.3, 1);

  // wandering planets on slender arms
  for (let i = 0; i < 5; i++) {
    const g = pivot();
    const rr = R * (0.26 + i * 0.064), y = R * (rand() - 0.5) * 0.22;
    const pl = [];
    pl.push(sphere(R * (0.018 + rand() * 0.022), rr, y, 0, i % 2 ? M.LAPIS : M.ENGRAVED, 20, 14));
    pl.push(box(rr, R * 0.005, R * 0.005, rr / 2, y, 0, M.GOLD));
    pl.push(torus(R * 0.045, R * 0.004, rr, y, 0, M.GOLD, Math.PI * 2, 5, 32));
    add(new THREE.Mesh(merge(pl), mats.surface), g);
    spin(g, 'y', 0.3 - i * 0.04, rand() * 6.28);
  }
  scene.add(root);

  // chain up into the dome
  const top = spec.p[1] + R * 1.2, end = 408;
  const linkR = Math.max(0.34, R * 0.022);
  const link = part(new THREE.TorusGeometry(linkR, linkR * 0.24, 6, 12).scale(1, 1.55, 1), M.GOLD);
  const step = linkR * 2.35;
  const links = [];
  for (let i = 0, y = top; y < end && i < 600; i++, y += step) {
    links.push(mat4(spec.p[0], y, spec.p[2], i % 2 ? FLAT : 0));
  }
  scene.add(shadows(instances(link, mats.surface, links), false, true));
  return { root, spinners };
}

export function buildProps(scene, mats) {
  for (const st of STAIRS) staircase(scene, mats, st);
  const rigs = ASTROLABES.map(a => astrolabe(scene, mats, a));
  return {
    update(t) {
      for (const { spinners } of rigs) for (const s of spinners) s.obj.rotation[s.axis] = s.phase + s.speed * t;
    },
  };
}
