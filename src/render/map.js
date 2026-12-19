// Parambu Wars: floating Kerala islands map (Three.js, no game engine).
//
//   import * as THREE from 'three';
//   import { buildMap, setupSky } from './map.js';
//   const map = buildMap(THREE);   scene.add(map.group);
//   const sky = setupSky(THREE, scene);   // call sky.update(time, camera) every frame
//
// Gameplay helpers (all in world units):
//   map.heightAt(x, z, fromY, stepUp)  -> ground height under (x,z), or -Infinity if void
//   map.pushOut(pos, radius)           -> pushes pos {x,y,z} out of walls/trees/huts
//   map.spawnPoints, map.pickupSpots, map.fallY (respawn when y < fallY)
//
// The whole static map is merged into one mesh (plus one line mesh), so it is cheap to draw on phones.

// ---------------------------------------------------------------- helpers
function makeRng(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
const hash3 = (a, b, c) => {
  const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

function makeBatch(THREE, rnd) {
  const pos = [], nor = [], col = [], lines = [];
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const c = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  const cache = {};
  const ni = (key, make) => cache[key] ?? (cache[key] = (g => g.index ? g.toNonIndexed() : g)(make()));
  const G = {
    box: () => ni('box', () => new THREE.BoxGeometry(1, 1, 1)),
    cyl: k => ni('cyl' + k, () => new THREE.CylinderGeometry(1, 1, 1, k)),
    cone: k => ni('cone' + k, () => new THREE.ConeGeometry(1, 1, k)),
    pyr: () => ni('pyr', () => new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4)),
    sph: () => ni('sph', () => new THREE.SphereGeometry(1, 8, 6)),
    ico: () => ni('ico', () => new THREE.IcosahedronGeometry(1, 0)),
    leaf: () => ni('leaf', () => new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0)),
    frond: () => ni('frond', () => new THREE.ConeGeometry(0.5, 3.4, 4).translate(0, 1.7, 0).rotateZ(-Math.PI / 2)),
  };

  // Adds a geometry (already non-indexed) with transform p = {x,y,z,rx,ry,rz,sx,sy,sz}
  function add(g, color, p = {}) {
    dummy.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
    dummy.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    dummy.scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    dummy.updateMatrix();
    const m = dummy.matrix;
    nm.getNormalMatrix(m);
    c.setHex(color);
    const k = 1 + (rnd() - 0.5) * 2 * (p.jitter ?? 0.05);
    const pa = g.attributes.position, na = g.attributes.normal;
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(m);
      n.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z);
      col.push(c.r * k, c.g * k, c.b * k);
    }
    if (p.edges) {
      for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) {
        const j = i | b;
        v.set(i & 1 ? .5 : -.5, i & 2 ? .5 : -.5, i & 4 ? .5 : -.5).applyMatrix4(m); lines.push(v.x, v.y, v.z);
        v.set(j & 1 ? .5 : -.5, j & 2 ? .5 : -.5, j & 4 ? .5 : -.5).applyMatrix4(m); lines.push(v.x, v.y, v.z);
      }
    }
  }

  function mesh(matOpts = {}, lineColor = 0x4a2512) {
    const grp = new THREE.Group();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0, ...matOpts,
    }));
    m.castShadow = m.receiveShadow = true;
    grp.add(m);
    if (lines.length) {
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
      grp.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: lineColor, transparent: true, opacity: 0.55 })));
    }
    return grp;
  }
  return { G, add, mesh };
}

function signTexture(THREE, text, bg, fg) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const x = cv.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 128);
  x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(8, 8, 496, 112);
  x.fillStyle = fg; x.font = 'bold 64px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- the map
export function buildMap(THREE, opts = {}) {
  const rnd = makeRng(opts.seed ?? 11);
  const rr = (a, b) => a + (b - a) * rnd();
  const B = makeBatch(THREE, rnd);
  const { G, add } = B;
  const root = new THREE.Group();

  const islands = [], bridges = [], boxes = [], circles = [];
  const spawnPoints = [], pickupSpots = [];
  const tufts = []; // decided after layout

  const C = {
    grass: 0x62b53c, soil: 0x7a4f2c, rock1: 0xa88868, rock2: 0x8c6f52, rock3: 0x70573f,
    lat: 0xb8693c, latDark: 0x8c4a28, latLight: 0xd08a58, cream: 0xf2e6c6, roof: 0xc23d28,
    wood: 0x8a5a2b, woodDark: 0x5a3a1e, path: 0xcf9560, leaf: 0x2f9a3e, leaf2: 0x46b24c,
    trunk: 0x72502e, trunk2: 0x5c3e24, thatch: 0xd8b24e, water: 0x3fb0c8, dark: 0x3a2616,
  };

  const block = (color, cx, y0, cz, w, h, d, p = {}) =>
    add(G.box(), color, { x: cx, y: y0 + h / 2, z: cz, sx: w, sy: h, sz: d, ...p });
  const solid = (cx, cz, w, d, y0, h) =>
    boxes.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, bottom: y0, top: y0 + h });
  const cover = (cx, y0, cz, w, h, d, color = C.lat) => {
    block(color, cx, y0, cz, w, h, d, { edges: true });
    block(C.latLight, cx, y0 + h, cz, w + 0.1, 0.1, d + 0.1);
    solid(cx, cz, w, d, y0, h + 0.1);
  };
  const tree = (x, z, r, top) => circles.push({ x, z, r, top });

  // -------- islands
  function island(name, x, z, r, y) {
    islands.push({ name, x, z, r, y });
    add(G.cyl(32), C.grass, { x, y: y - 0.4, z, sx: r, sy: 0.8, sz: r, jitter: 0.02 });
    add(G.cyl(32), C.soil, { x, y: y - 1.1, z, sx: r * 0.97, sy: 0.6, sz: r * 0.97, jitter: 0.02 });
    // chunky rock underside, three jittered stacked cones
    const H = r * 1.3;
    let yTop = y - 1.4;
    const segs = [[0.97, 0.78, 0.30, C.rock1], [0.78, 0.45, 0.35, C.rock2], [0.45, 0.08, 0.35, C.rock3]];
    segs.forEach(([r0, r1, f, color], si) => {
      const h = H * f;
      const g = new THREE.CylinderGeometry(r * r0, r * r1, h, 14, 2);
      g.translate(0, yTop - h / 2, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
        if (si === 0 && Math.abs(py - (y - 1.4)) < 1e-4) continue;
        const k = 1 + (hash3(px + x, py, pz + z) - 0.5) * 0.35;
        p.setXYZ(i, px * k, py + (hash3(px, py + 1, pz) - 0.5) * 0.9, pz * k);
      }
      g.computeVertexNormals();
      add(g.toNonIndexed(), color, { x, z, jitter: 0.03 });
      yTop -= h;
    });
    // floating debris
    for (let i = 0; i < 3; i++) {
      const a = rnd() * 6.283, d = r * rr(1.15, 1.5), s = rr(0.5, 1.3);
      add(G.ico(), C.rock2, { x: x + Math.cos(a) * d, y: y - rr(1, H * 0.8), z: z + Math.sin(a) * d, sx: s, sy: s * 0.8, sz: s, ry: rnd() * 3 });
    }
    // lighter grass patches
    for (let i = 0; i < Math.floor(r * 0.9); i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * r * 0.85, s = rr(1.5, 3.5);
      add(G.cyl(10), 0x76c845, { x: x + Math.cos(a) * d, y: y + 0.02, z: z + Math.sin(a) * d, sx: s, sy: 0.04, sz: s, jitter: 0.03 });
    }
  }

  // -------- bridges (also act as ramps for collision)
  function bridge(a, b, w = 4.6) {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
    const sx = a.x + ux * (a.r - 0.6), sz = a.z + uz * (a.r - 0.6);
    const ex = b.x - ux * (b.r - 0.6), ez = b.z - uz * (b.r - 0.6);
    const L = Math.hypot(ex - sx, ez - sz), dy = b.y - a.y;
    bridges.push({ x0: sx, z0: sz, y0: a.y, x1: ex, z1: ez, y1: b.y, w, L });
    const yaw = Math.atan2(ux, uz), pitch = -Math.atan2(dy, L), px = uz, pz = -ux;
    const N = Math.round(L / 0.95);
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N;
      add(G.box(), i % 2 ? 0x9b6a38 : 0x8a5a2e, {
        x: sx + (ex - sx) * t, y: a.y + dy * t - 0.1, z: sz + (ez - sz) * t,
        sx: w, sy: 0.2, sz: (L / N) * 0.86, ry: yaw, rx: pitch,
      });
    }
    const mx = (sx + ex) / 2, mz = (sz + ez) / 2, my = (a.y + b.y) / 2;
    for (const side of [-1, 1]) {
      const ox = px * side * (w / 2 - 0.15), oz = pz * side * (w / 2 - 0.15);
      add(G.box(), C.woodDark, { x: mx + ox, y: my - 0.32, z: mz + oz, sx: 0.3, sy: 0.35, sz: L, ry: yaw, rx: pitch });
      add(G.box(), 0xd8c18a, { x: mx + ox, y: my + 1.0, z: mz + oz, sx: 0.1, sy: 0.1, sz: L, ry: yaw, rx: pitch });
      add(G.box(), 0xd8c18a, { x: mx + ox, y: my + 0.5, z: mz + oz, sx: 0.07, sy: 0.07, sz: L, ry: yaw, rx: pitch });
      const np = Math.floor(L / 3) + 1;
      for (let i = 0; i < np; i++) {
        const t = np === 1 ? 0.5 : i / (np - 1);
        add(G.box(), C.woodDark, {
          x: sx + (ex - sx) * t + ox, y: a.y + dy * t + 0.5, z: sz + (ez - sz) * t + oz, sx: 0.2, sy: 1.15, sz: 0.2,
        });
      }
    }
    return { sx, sz, ex, ez };
  }

  // plank ramp used for ladders / watch-hut stairs
  function ramp(x0, z0, y0, x1, z1, y1, w, color = C.wood) {
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), dy = y1 - y0;
    bridges.push({ x0, z0, y0, x1, z1, y1, w, L });
    add(G.box(), color, {
      x: (x0 + x1) / 2, y: (y0 + y1) / 2 - 0.1, z: (z0 + z1) / 2, sx: w, sy: 0.2, sz: Math.hypot(L, dy),
      ry: Math.atan2(dx, dz), rx: -Math.atan2(dy, L), edges: true,
    });
  }

  // -------- props
  function palm(x, z, y, h = rr(7.5, 10)) {
    const lean = rr(0.8, 2.2), ang = rnd() * 6.283, seg = 7;
    const pt = t => [x + Math.cos(ang) * lean * t * t, y + h * t, z + Math.sin(ang) * lean * t * t];
    for (let i = 0; i < seg; i++) {
      const a = pt(i / seg), b = pt((i + 1) / seg);
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
      const rad = 0.36 * (1 - (i / seg) * 0.4);
      add(G.cyl(7), i % 2 ? C.trunk : C.trunk2, {
        x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, sx: rad, sy: len * 1.02, sz: rad,
        ry: Math.atan2(dx, dz), rx: Math.acos(dy / len),
      });
    }
    const top = pt(1);
    for (let i = 0; i < 9; i++) {
      add(G.frond(), i % 2 ? C.leaf : C.leaf2, {
        x: top[0], y: top[1], z: top[2], sx: rr(0.8, 1.15), sy: 0.16, sz: 1.5,
        ry: (i / 9) * 6.283 + rr(-0.15, 0.15), rz: -rr(0.25, 0.75),
      });
    }
    for (let i = 0; i < 3; i++) {
      add(G.sph(), 0x5b3a1e, { x: top[0] + Math.cos(i * 2.1) * 0.35, y: top[1] - 0.35, z: top[2] + Math.sin(i * 2.1) * 0.35, sx: 0.25, sy: 0.25, sz: 0.25 });
    }
    tree(x, z, 0.55, y + h);
  }

  function banana(x, z, y) {
    add(G.cyl(6), 0x8cc05a, { x, y: y + 1.0, z, sx: 0.2, sy: 2.0, sz: 0.2 });
    for (let i = 0; i < 6; i++) {
      add(G.leaf(), i % 2 ? 0x4aa83c : 0x5cba48, {
        x, y: y + 2.0, z, sx: 2.3, sy: 0.05, sz: 0.95, ry: (i / 6) * 6.283 + rr(-0.2, 0.2), rz: rr(0.45, 0.9),
      });
    }
    add(G.sph(), 0x9acd4a, { x: x + 0.25, y: y + 1.6, z, sx: 0.2, sy: 0.3, sz: 0.2 });
    tree(x, z, 0.35, y + 2);
  }

  function hay(x, z, y) {
    add(G.cone(10), 0xd9a52b, { x, y: y + 1.2, z, sx: 1.5, sy: 2.4, sz: 1.5 });
    add(G.cone(6), 0xb88820, { x, y: y + 2.55, z, sx: 0.3, sy: 0.6, sz: 0.3 });
    tree(x, z, 1.3, y + 2.4);
  }

  function boulder(x, z, y, s = 1.3) {
    add(G.ico(), C.rock2, { x, y: y + s * 0.5, z, sx: s, sy: s * 0.8, sz: s, ry: rnd() * 3 });
    tree(x, z, s * 0.85, y + s);
  }

  function column(x, z, y, h) {
    add(G.cyl(8), 0xd2a070, { x, y: y + h / 2, z, sx: 0.6, sy: h, sz: 0.6, edges: false });
    add(G.box(), C.latLight, { x, y: y + 0.2, z, sx: 1.2, sy: 0.4, sz: 1.2, edges: true });
    add(G.box(), C.latLight, { x, y: y + h + 0.15, z, sx: 1.1, sy: 0.3, sz: 1.1, edges: true });
    tree(x, z, 0.7, y + h);
  }

  function hut(cx, cz, y, w, d, h = 2.7, front = 1) {
    block(C.latDark, cx, y, cz, w + 0.4, 0.5, d + 0.4, { edges: true });
    block(C.cream, cx, y + 0.5, cz, w, h - 0.5, d, { jitter: 0.02 });
    add(G.pyr(), C.roof, {
      x: cx, y: y + h + 0.9, z: cz, sx: (w / 2 + 1.0) / 0.7071, sy: 1.8, sz: (d / 2 + 1.0) / 0.7071,
    });
    const fz = cz + front * (d / 2 + 0.03);
    block(0x5a3a1e, cx, y + 0.5, fz, 1.0, 1.9, 0.08);
    for (const sx of [-1, 1]) {
      block(C.dark, cx + sx * (w / 2 - 0.9), y + 1.3, fz, 0.7, 0.7, 0.08);
      block(C.dark, cx + sx * (w / 2 + 0.03), y + 1.3, cz, 0.08, 0.7, 0.7);
      block(C.dark, cx - sx * (w / 2 + 0.03), y + 1.3, cz + 0.2, 0.08, 0.7, 0.7);
    }
    // verandah
    const vd = 1.7, vz = cz + front * (d / 2 + vd / 2);
    block(C.latDark, cx, y, vz, w + 0.4, 0.25, vd, { edges: true });
    add(G.box(), C.roof, { x: cx, y: y + h - 0.15, z: vz + front * 0.15, sx: w + 1.2, sy: 0.18, sz: vd + 0.5, rx: front * 0.08 });
    for (const sx of [-1, 1]) block(C.woodDark, cx + sx * (w / 2 - 0.1), y + 0.25, cz + front * (d / 2 + vd - 0.15), 0.22, h - 0.5, 0.22);
    solid(cx, cz, w + 0.4, d + 0.4, y, h + 1.2);
    solid(cx, vz, w + 0.4, vd, y, 0.25);
  }

  function chayaKada(cx, cz, y) {
    cover(cx, y, cz, 3.4, 1.0, 1.2, C.lat);
    block(C.wood, cx, y + 1.1, cz, 3.7, 0.1, 1.5, { edges: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(C.woodDark, cx + sx * 1.8, y, cz + sz * 1.4, 0.2, 2.6, 0.2);
    add(G.box(), 0x3a7bd5, { x: cx, y: y + 2.75, z: cz, sx: 4.4, sy: 0.18, sz: 3.6, rx: 0.12, edges: true });
    block(C.cream, cx, y + 1.2, cz - 1.0, 3.4, 1.4, 0.15);
    // glasses, kettle, bananas
    for (let i = 0; i < 4; i++) block(0xf5f5f5, cx - 1.1 + i * 0.35, y + 1.2, cz + 0.2, 0.18, 0.28, 0.18);
    add(G.cyl(10), 0xc9c9c9, { x: cx + 1.1, y: y + 1.5, z: cz, sx: 0.28, sy: 0.55, sz: 0.28 });
    for (let i = 0; i < 4; i++) add(G.sph(), 0xf2cf3a, { x: cx - 1.3 + i * 0.3, y: y + 2.1, z: cz + 1.5, sx: 0.12, sy: 0.4, sz: 0.12 });
    // benches
    block(C.wood, cx - 1.2, y, cz + 3.0, 1.8, 0.5, 0.5, { edges: true });
    block(C.wood, cx + 1.2, y, cz + 3.0, 1.8, 0.5, 0.5, { edges: true });
    solid(cx, cz, 3.7, 1.5, y, 1.2);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65),
      new THREE.MeshBasicMaterial({ map: signTexture(THREE, 'CHAYA KADA', '#f2c230', '#7a2418') }));
    sign.position.set(cx, y + 2.35, cz + 1.84);
    root.add(sign);
  }

  function tower(cx, cz, y) {
    const tiers = [6, 5.6, 5.2, 4.8, 4.4];
    tiers.forEach((w, i) => block(i % 2 ? C.lat : 0xc2764a, cx, y + i * 4, cz, w, 4, w, { edges: true }));
    block(C.latLight, cx, y + 20, cz, 7.2, 0.7, 7.2, { edges: true });
    for (const sx of [-1, 1]) {
      block(C.lat, cx + sx * 3.3, y + 20.7, cz, 0.6, 0.9, 7.2, { edges: true });
      block(C.lat, cx, y + 20.7, cz + sx * 3.3, 7.2, 0.9, 0.6, { edges: true });
    }
    block(C.dark, cx, y, cz + 3.01, 1.6, 2.6, 0.1);
    for (let i = 0; i < 3; i++) block(C.dark, cx, y + 5.5 + i * 4, cz + 2.81 - 0.0, 0.5, 1.4, 0.1);
    block(C.woodDark, cx, y + 20.7, cz, 0.18, 4.2, 0.18);
    add(G.box(), 0xff8a1a, { x: cx + 0.7, y: y + 24.4, z: cz, sx: 1.4, sy: 0.9, sz: 0.06 });
    solid(cx, cz, 6, 6, y, 20.7);
    return y + 20.7;
  }

  function rickshaw(cx, cz, y) {
    block(0xf2c200, cx, y + 0.35, cz, 1.5, 0.8, 2.5, { edges: true });
    block(0x1d1d1d, cx, y + 1.15, cz - 0.55, 1.5, 0.95, 1.4);
    block(0x1d1d1d, cx, y + 2.05, cz - 0.45, 1.7, 0.12, 1.7);
    block(0x9fd4e8, cx, y + 1.15, cz + 0.1, 1.3, 0.8, 0.06);
    for (const [px, pz] of [[-0.8, -0.9], [0.8, -0.9], [0, 1.0]]) {
      add(G.cyl(10), 0x151515, { x: cx + px, y: y + 0.32, z: cz + pz, sx: 0.32, sy: 0.22, sz: 0.32, rz: Math.PI / 2 });
    }
    solid(cx, cz, 1.8, 2.6, y, 1.9);
  }

  function lateriteWall(cx, cz, y, len, alongX = true) {
    const w = alongX ? len : 0.55, d = alongX ? 0.55 : len;
    block(C.lat, cx, y, cz, w, 1.15, d, { edges: true });
    block(C.latDark, cx, y + 1.15, cz, w + 0.12, 0.14, d + 0.12);
    solid(cx, cz, w, d, y, 1.29);
  }

  function teaRows(cx, cz, y, rows, len) {
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < len; i++) {
        const x = cx + r * 2.7, z = cz + (i - len / 2) * 1.45;
        add(G.sph(), i % 2 ? 0x2e8b3a : 0x3da147, { x, y: y + 0.4, z, sx: 0.85, sy: 0.55, sz: 0.85 });
      }
    }
  }

  function paddy(cx, cz, y, w, d) {
    for (const [bx, bz, bw, bd] of [[cx, cz - d / 2, w + 0.7, 0.7], [cx, cz + d / 2, w + 0.7, 0.7], [cx - w / 2, cz, 0.7, d], [cx + w / 2, cz, 0.7, d]]) {
      block(0x8d6a40, bx, y, bz, bw, 0.4, bd, { jitter: 0.04 });
    }
    block(0x74c0d0, cx, y, cz, w, 0.08, d, { jitter: 0.01 });
    for (let i = 0; i < Math.floor(w / 0.95); i++) for (let j = 0; j < Math.floor(d / 0.95); j++) {
      const x = cx - w / 2 + 0.6 + i * 0.95, z = cz - d / 2 + 0.6 + j * 0.95;
      for (let k = 0; k < 3; k++) {
        add(G.cone(4), k ? 0x8fd14f : 0x6fbf3f, { x: x + (k - 1) * 0.12, y: y + 0.45, z: z + rr(-0.1, 0.1), sx: 0.07, sy: 0.75, sz: 0.07, rz: (k - 1) * 0.15, jitter: 0.08 });
      }
    }
  }

  // -------- layout
  const I = {};
  const defs = [
    ['hub', 0, 0, 18, 0], ['N', 0, -52, 12, 4], ['S', 0, 52, 12, 4], ['E', 52, 0, 12, 8], ['W', -52, 0, 12, 8],
    ['NE', 40, -40, 7, 6], ['NW', -40, -40, 7, 6], ['SE', 40, 40, 7, 6], ['SW', -40, 40, 7, 6],
  ];
  for (const [n, x, z, r, y] of defs) { island(n, x, z, r, y); I[n] = islands[islands.length - 1]; }

  const links = [['hub', 'N'], ['hub', 'S'], ['hub', 'E'], ['hub', 'W'],
    ['N', 'NE'], ['NE', 'E'], ['E', 'SE'], ['SE', 'S'], ['S', 'SW'], ['SW', 'W'], ['W', 'NW'], ['NW', 'N']];
  const junctions = [];
  for (const [a, b] of links) {
    const j = bridge(I[a], I[b]);
    junctions.push([I[a], j.sx, j.sz], [I[b], j.ex, j.ez]);
  }
  for (const [isl, jx, jz] of junctions) { // mud paths from every bridge head
    const dx = isl.x - jx, dz = isl.z - jz, len = Math.hypot(dx, dz) * 0.85;
    add(G.box(), C.path, { x: jx + dx * 0.425, y: isl.y + 0.045, z: jz + dz * 0.425, sx: 3.8, sy: 0.1, sz: len, ry: Math.atan2(dx, dz), jitter: 0.03 });
  }

  // HUB: village
  const hubTop = tower(0, 0, 0);
  hut(-11, 8, 0, 5, 4.2); hut(11, 9, 0, 5.2, 4.4); hut(11, -10, 0, 4.6, 4.2); hut(-12, -9, 0, 4.8, 4);
  chayaKada(-4, -13, 0);
  lateriteWall(-9, 3, 0, 8); lateriteWall(9, 4, 0, 8); lateriteWall(7, -5, 0, 7, false); lateriteWall(-7, -4, 0, 6, false);
  hay(5.5, 10, 0); hay(-4, 9, 0);
  cover(5, 0, -5, 2.2, 1.3, 2.2); cover(-4.5, 0, 5.5, 2.4, 1.4, 1.6); cover(4.5, 0, 6.5, 1.8, 1.2, 1.8);
  cover(-5.5, 0, -7, 2, 1.2, 2); cover(-5.5, 1.3, -7, 1.3, 1.0, 1.3);
  rickshaw(3.5, -9.5, 0); rickshaw(-3.8, 12, 0);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * 6.283 + 0.14, near = Math.abs(((a % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2));
    if (near < 0.3 || near > Math.PI / 2 - 0.3) continue;
    palm(Math.cos(a) * 15.6, Math.sin(a) * 15.6, 0);
  }
  banana(-15, 0.5, 0); banana(-14.4, -2.2, 0); banana(15, -1, 0);

  // N: tea estate
  teaRows(-9, -52, 4, 2, 7); teaRows(6.5, -52, 4, 2, 7);
  block(0xd8c9a8, 0, 4, -60, 9, 3.2, 4, { edges: true });
  for (const s of [-1, 1]) add(G.box(), 0x6c8fb0, { x: s * 2.3, y: 4 + 4.0, z: -60, sx: 5.2, sy: 0.18, sz: 4.8, rz: -s * 0.5, edges: true });
  block(C.dark, 0, 4, -57.95, 1.8, 2.2, 0.1);
  solid(0, -60, 9, 4, 4, 3.4);
  for (const [px, pz] of [[7, -46], [9, -46], [7, -44], [9, -44]]) block(C.woodDark, px, 4, pz, 0.22, 3.2, 0.22);
  block(C.wood, 8, 7.2, -45, 3, 0.25, 3, { edges: true }); solid(8, -45, 3, 3, 4, 3.45);
  add(G.pyr(), C.thatch, { x: 8, y: 8.7, z: -45, sx: 2.6, sy: 1.6, sz: 2.6 });
  ramp(8, -41.8, 4, 8, -43.6, 7.45, 1.3);
  cover(-4.5, 4, -49, 2.4, 1.3, 1.8); cover(4.5, 4, -55, 2.2, 1.3, 2); lateriteWall(-6, -45.5, 4, 5);
  boulder(-4, -57, 4, 1.4); boulder(5, -58, 4, 1.1); boulder(-10, -46, 4, 1.2);
  palm(-9.5, -57, 4); palm(10, -54, 4); palm(-3, -45, 4, 8);

  // S: paddy fields
  paddy(-6.4, 51, 4, 7.4, 9); paddy(6.4, 51, 4, 7.4, 9);
  for (const [px, pz] of [[-1.5, 58.5], [1.5, 58.5], [-1.5, 61.5], [1.5, 61.5]]) block(C.woodDark, px, 4, pz, 0.25, 3.0, 0.25);
  block(C.wood, 0, 6.7, 60, 3.8, 0.3, 3.8, { edges: true }); solid(0, 60, 3.8, 3.8, 4, 3.0);
  add(G.pyr(), C.thatch, { x: 0, y: 8.6, z: 60, sx: 3.4, sy: 2.0, sz: 3.4 });
  block(C.wood, 0, 7.0, 61.9, 3.8, 0.7, 0.15);
  ramp(0, 53.8, 4, 0, 58.2, 6.95, 1.5);
  cover(-4.5, 4, 43.6, 2.4, 1.3, 1.8); cover(4.5, 4, 43.6, 2.4, 1.3, 1.8);
  lateriteWall(-8, 61, 4, 4); hay(8, 60, 4); hay(-9, 59.5, 4);
  palm(-8, 59, 4); palm(8.4, 57.5, 4, 8.5); boulder(10, 47, 4, 1.1);

  // E: ruins on high ground
  block(0xc9915f, 55, 8, 0, 9.5, 0.65, 9.5, { edges: true }); solid(55, 0, 9.5, 9.5, 8, 0.65);
  block(0xc9915f, 55, 8.65, 0, 6.5, 0.65, 6.5, { edges: true }); solid(55, 0, 6.5, 6.5, 8.65, 0.65);
  block(0xc9915f, 55, 9.3, 0, 3.5, 0.65, 3.5, { edges: true }); solid(55, 0, 3.5, 3.5, 9.3, 0.65);
  block(C.lat, 55, 9.95, 0, 0.9, 3.6, 0.9, { edges: true });
  add(G.sph(), 0xe0a820, { x: 55, y: 13.75, z: 0, sx: 0.4, sy: 0.4, sz: 0.4 });
  solid(55, 0, 0.9, 0.9, 9.95, 3.6);
  column(46, -6, 8, 4.6); column(46, 6, 8, 3.2); column(59, -8, 8, 4.0); column(60.5, 7, 8, 2.2);
  add(G.cyl(8), 0xd2a070, { x: 50, y: 8.6, z: 8.5, sx: 0.6, sy: 4, sz: 0.6, rz: Math.PI / 2, ry: 0.3 }); solid(50, 8.5, 4, 1.2, 8, 1.2);
  cover(49.5, 8, -3.5, 3.2, 1.6, 1.0); cover(49.5, 8, 4, 3.2, 1.6, 1.0); cover(61, 8, 0, 1.0, 1.6, 3.2);
  palm(47, 9, 8); palm(61, -3, 8); palm(54, -9.5, 8, 8);

  // W: backwater
  add(G.cyl(28), 0x3fb0c8, { x: -55.5, y: 8.1, z: 0, sx: 7, sy: 0.06, sz: 7, jitter: 0.01 });
  add(G.cyl(28), 0x7fd2e0, { x: -55.5, y: 8.11, z: 0, sx: 5.5, sy: 0.06, sz: 5.5, jitter: 0.01 });
  for (let x = -57.8; x < -49.9; x += 0.9) block(x > -54 ? 0x9b6a38 : 0x8a5a2e, x, 8.25, 0, 0.8, 0.12, 1.9, { jitter: 0.06 });
  for (const x of [-57.5, -53.5, -50.5]) for (const s of [-1, 1]) block(C.woodDark, x, 7.7, s * 0.9, 0.18, 1.0, 0.18);
  solid(-54, 0, 8, 1.9, 8, 0.5);
  // houseboat
  block(0x4a2f1c, -56, 8.1, -3, 7.2, 1.0, 2.7, { edges: true });
  for (const s of [-1, 1]) add(G.box(), 0x4a2f1c, { x: -56 + s * 3.8, y: 9.0, z: -3, sx: 0.9, sy: 0.35, sz: 2.4, rz: -s * 0.5 });
  block(0x8a5a2b, -56, 9.1, -3, 6.4, 1.4, 2.3, { edges: true });
  add(G.cyl(10), C.thatch, { x: -56, y: 10.6, z: -3, sx: 1.5, sy: 7.0, sz: 1.7, rz: Math.PI / 2 });
  for (let i = 0; i < 4; i++) block(C.dark, -58 + i * 1.3, 9.6, -1.82, 0.6, 0.6, 0.06);
  solid(-56, -3, 7.2, 2.7, 8, 3.2);
  // canoe + lotus
  add(G.box(), 0x6b4a2b, { x: -53, y: 8.25, z: 3.4, sx: 3.0, sy: 0.35, sz: 0.9, ry: 0.2, edges: true });
  for (const s of [-1, 1]) add(G.cone(4), 0x6b4a2b, { x: -53 + s * 1.7, y: 8.25, z: 3.4 + s * 0.3, sx: 0.4, sy: 0.9, sz: 0.4, rz: -s * Math.PI / 2, ry: 0.2 });
  for (let i = 0; i < 8; i++) {
    const a = rnd() * 6.283, d = rr(2, 6), x = -55.5 + Math.cos(a) * d, z = Math.sin(a) * d;
    if (z > -4.5 && z < 1.5 && x > -61) continue;
    add(G.cyl(8), 0x5fbf6a, { x, y: 8.15, z, sx: 0.6, sy: 0.04, sz: 0.6 });
    if (i % 2) add(G.sph(), 0xf28ab8, { x, y: 8.25, z, sx: 0.16, sy: 0.16, sz: 0.16 });
  }
  cover(-47, 8, -7, 2.6, 1.3, 1.6); cover(-47, 8, 7.5, 2.6, 1.3, 1.6); lateriteWall(-45.5, 0, 8, 4, false);
  palm(-47, 10, 8); palm(-61, 7, 8, 8.5); palm(-62, -4, 8); palm(-50, -10, 8, 8); banana(-45, -4.5, 8); banana(-44.6, 4.5, 8);

  // corner islands
  function corner(name, kind) {
    const isl = I[name], sx = Math.sign(isl.x), sz = Math.sign(isl.z), y = isl.y, X = a => isl.x + sx * a, Z = b => isl.z + sz * b;
    if (kind === 'fort') {
      cover(X(3.6), y, Z(1.4), 3.4, 1.6, 1.0); cover(X(1.4), y, Z(3.6), 1.0, 1.6, 3.4); cover(X(3.8), y, Z(3.8), 1.4, 1.0, 1.4);
      palm(X(4.4), Z(0.2), y, 7.5);
    } else if (kind === 'ruins') {
      column(X(3), Z(1), y, 4.5); column(X(1.2), Z(3.4), y, 3); column(X(3.8), Z(3.6), y, 2.2);
      add(G.cyl(8), 0xd2a070, { x: X(2), y: y + 0.6, z: Z(-0.8), sx: 0.6, sy: 3.4, sz: 0.6, rz: Math.PI / 2, ry: 0.5 }); solid(X(2), Z(-0.8), 2.6, 1.2, y, 1.2);
      palm(X(4.6), Z(1.5), y, 7);
    } else if (kind === 'hut') {
      hut(X(3.4), Z(3.2), y, 3.8, 3.2, 2.5, sz); lateriteWall(X(3.4), Z(0), y, 3.6); hay(X(0.8), Z(4), y);
      palm(X(5), Z(1), y, 7);
    } else {
      [[1, 1], [2.6, 0.8], [4.2, 1.2], [1.2, 3.0], [3, 3.4], [4.6, 3.2], [2.2, 5]].forEach(([a, b]) => banana(X(a), Z(b), y));
      cover(X(0.4), y, Z(5.2), 2.2, 1.2, 1.4);
    }
  }
  corner('NE', 'fort'); corner('NW', 'ruins'); corner('SE', 'hut'); corner('SW', 'bananas');

  // grass tufts (skipped where something stands)
  const blocked = (x, z) => boxes.some(b => x > b.minX - 0.6 && x < b.maxX + 0.6 && z > b.minZ - 0.6 && z < b.maxZ + 0.6)
    || circles.some(c => (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + 0.5) ** 2)
    || bridges.some(b => { const t = ((x - b.x0) * (b.x1 - b.x0) + (z - b.z0) * (b.z1 - b.z0)) / (b.L * b.L); return t > -0.05 && t < 1.05 && Math.abs((x - b.x0) * (b.z1 - b.z0) - (z - b.z0) * (b.x1 - b.x0)) / b.L < b.w / 2 + 0.3; });
  for (const isl of islands) {
    const count = Math.floor(isl.r * isl.r * 0.55);
    for (let i = 0; i < count; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * (isl.r - 0.6), x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
      if (blocked(x, z)) continue;
      for (let k = 0; k < 3; k++) {
        add(G.cone(3), k ? 0x82d04c : 0x4f9a2e, { x: x + (k - 1) * 0.09, y: isl.y + 0.22, z: z + rr(-0.06, 0.06), sx: 0.08, sy: rr(0.35, 0.6), sz: 0.08, rz: (k - 1) * 0.25, jitter: 0.1 });
      }
    }
  }

  // spawn points and pickup suggestions
  const sp = (x, z, y, face) => spawnPoints.push({ x, y, z, yaw: face });
  sp(-7, 0, 0, Math.PI / 2); sp(7, 0, 0, -Math.PI / 2); sp(0, -8, 0, 0); sp(0, 8, 0, Math.PI);
  sp(0, -48, 4, 0); sp(0, 48, 4, Math.PI); sp(46, 0, 8, -Math.PI / 2); sp(-46, 0, 8, Math.PI / 2);
  const ps = (x, z, y, kind) => pickupSpots.push({ x, y, z, kind });
  ps(0, 0, hubTop, 'weapon'); ps(-6, 1, 0, 'health'); ps(6, -1, 0, 'ammo'); ps(0, 14, 0, 'grenade');
  ps(0, -52, 4, 'health'); ps(0, 52, 4, 'fuel'); ps(56.3, 0, 9.95, 'weapon'); ps(-47, 0, 8, 'ammo');
  for (const n of ['NE', 'NW', 'SE', 'SW']) ps(I[n].x - Math.sign(I[n].x) * 0.5, I[n].z - Math.sign(I[n].z) * 0.5, I[n].y, n === 'NE' || n === 'SW' ? 'grenade' : 'fuel');

  root.add(B.mesh());

  // -------- collision helpers
  function heightAt(x, z, fromY = 1e9, stepUp = 0.7) {
    let best = -Infinity;
    const lim = fromY + stepUp;
    for (const i of islands) if (i.y <= lim && i.y > best && (x - i.x) ** 2 + (z - i.z) ** 2 <= i.r * i.r) best = i.y;
    for (const b of bridges) {
      const t = ((x - b.x0) * (b.x1 - b.x0) + (z - b.z0) * (b.z1 - b.z0)) / (b.L * b.L);
      if (t < 0 || t > 1) continue;
      if (Math.abs((x - b.x0) * (b.z1 - b.z0) - (z - b.z0) * (b.x1 - b.x0)) / b.L > b.w / 2) continue;
      const h = b.y0 + (b.y1 - b.y0) * t;
      if (h <= lim && h > best) best = h;
    }
    for (const b of boxes) if (b.top <= lim && b.top > best && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) best = b.top;
    return best;
  }

  function pushOut(p, radius = 0.45) {
    let moved = false;
    for (const b of boxes) {
      if (p.y + 0.7 >= b.top || p.y + 1.8 <= b.bottom) continue;
      const cx = Math.min(Math.max(p.x, b.minX), b.maxX), cz = Math.min(Math.max(p.z, b.minZ), b.maxZ);
      let dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d >= radius) continue;
      if (d > 1e-6) { p.x += (dx / d) * (radius - d); p.z += (dz / d) * (radius - d); }
      else {
        const l = p.x - b.minX, r = b.maxX - p.x, f = p.z - b.minZ, k = b.maxZ - p.z, m = Math.min(l, r, f, k);
        if (m === l) p.x = b.minX - radius; else if (m === r) p.x = b.maxX + radius; else if (m === f) p.z = b.minZ - radius; else p.z = b.maxZ + radius;
      }
      moved = true;
    }
    for (const c of circles) {
      if (p.y + 0.7 >= c.top) continue;
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + radius;
      if (d >= m || d < 1e-6) continue;
      p.x = c.x + (dx / d) * m; p.z = c.z + (dz / d) * m; moved = true;
    }
    // Keep player inside bridge side fences/railings
    for (const b of bridges) {
      const dx = b.x1 - b.x0, dz = b.z1 - b.z0;
      const t = ((p.x - b.x0) * dx + (p.z - b.z0) * dz) / (b.L * b.L);
      if (t < 0.02 || t > 0.98) continue;
      const h = b.y0 + (b.y1 - b.y0) * t;
      if (p.y < h - 0.6 || p.y > h + 1.4) continue;
      const nx = -dz / b.L, nz = dx / b.L;
      const signedPerp = (p.x - b.x0) * nx + (p.z - b.z0) * nz;
      const maxPerp = b.w / 2 - radius - 0.25;
      if (Math.abs(signedPerp) > maxPerp && Math.abs(signedPerp) < b.w / 2 + 0.6) {
        const clamped = Math.sign(signedPerp) * maxPerp;
        const diff = clamped - signedPerp;
        p.x += nx * diff;
        p.z += nz * diff;
        moved = true;
      }
    }
    return moved;
  }

  return {
    group: root, islands, bridges, obstacles: boxes, trees: circles,
    spawnPoints, pickupSpots, fallY: -25, bounds: 70, heightAt, pushOut,
  };
}

// ---------------------------------------------------------------- sky, clouds, mountains, sea, lights
export function setupSky(THREE, scene, opts = {}) {
  const rnd = makeRng(5);
  const group = new THREE.Group();
  scene.add(group);

  const R = 900, sg = new THREE.SphereGeometry(R, 24, 16), sc = [];
  const top = new THREE.Color(0x2f62d0), mid = new THREE.Color(0x7fb8f0), hor = new THREE.Color(0xdff0ff), tmp = new THREE.Color();
  const p = sg.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / R;
    if (y <= 0) tmp.copy(hor);
    else if (y < 0.3) tmp.copy(hor).lerp(mid, y / 0.3);
    else tmp.copy(mid).lerp(top, Math.min(1, (y - 0.3) / 0.6));
    sc.push(tmp.r, tmp.g, tmp.b);
  }
  sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const dome = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -1;
  group.add(dome);

  scene.fog = new THREE.Fog(0xcfe8ff, 140, 700);

  // mountains
  const mb = makeBatch(THREE, rnd);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * 6.283 + rnd() * 0.2, d = 520 + rnd() * 120, h = 180 + rnd() * 170, r = 140 + rnd() * 90;
    mb.add(mb.G.cone(6), i % 2 ? 0x7d9bc6 : 0x6a88b6, { x: Math.cos(a) * d, y: -90 + h / 2, z: Math.sin(a) * d, sx: r, sy: h, sz: r, ry: rnd() * 3, jitter: 0.06 });
  }
  const mountains = mb.mesh({ roughness: 1 });
  mountains.children[0].castShadow = false; mountains.children[0].receiveShadow = false;
  group.add(mountains);

  // clouds
  const cb = makeBatch(THREE, rnd);
  for (let i = 0; i < 12; i++) {
    const a = rnd() * 6.283, d = 130 + rnd() * 330, cx = Math.cos(a) * d, cz = Math.sin(a) * d, cy = 70 + rnd() * 80, s = 14 + rnd() * 14;
    for (let k = 0; k < 5; k++) {
      cb.add(cb.G.sph(), 0xffffff, { x: cx + (k - 2) * s * 0.7, y: cy + (k % 2) * s * 0.25, z: cz + (rnd() - 0.5) * s * 0.5, sx: s * (0.7 + rnd() * 0.5), sy: s * 0.45, sz: s * 0.7, jitter: 0.02 });
    }
  }
  const clouds = cb.mesh({ emissive: 0x9fb0cc, emissiveIntensity: 0.55, roughness: 1 });
  clouds.children[0].castShadow = false; clouds.children[0].receiveShadow = false;
  group.add(clouds);

  // backwater far below
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2fa6c4, roughness: 0.35, metalness: 0.1 }));
  sea.position.y = -90;
  group.add(sea);

  let sun = null;
  if (opts.lights !== false) {
    scene.add(new THREE.HemisphereLight(0xdff0ff, 0x6a8f4a, 1.5));
    sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
    sun.position.set(110, 190, 70);
    sun.castShadow = true;
    sun.shadow.mapSize.set(opts.shadowSize ?? 2048, opts.shadowSize ?? 2048);
    const sh = sun.shadow.camera;
    sh.left = -110; sh.right = 110; sh.top = 110; sh.bottom = -110; sh.near = 20; sh.far = 500;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
    scene.add(sun);
  }

  return {
    group, sun,
    update(t, camera) {
      clouds.rotation.y = t * 0.004;
      if (camera) { dome.position.copy(camera.position); sea.position.x = camera.position.x; sea.position.z = camera.position.z; }
    },
  };
}
