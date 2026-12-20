// Militia Arena: an original enclosed multi-tier platform arena for jetpack fights (Three.js, no engine).
// Same interface as map.js: { group, islands, bridges, obstacles, trees, spawnPoints, pickupSpots, fallY, bounds, heightAt, pushOut, enclosed }
// islands/bridges are navigation zones + links for bots (bridges flagged `ramp` are real walkable ramps).
import { makeBatch, makeRng } from './map.js';

export function buildArena(THREE) {
  const rnd = makeRng(11);
  const B = makeBatch(THREE, rnd), G = B.G;
  const root = new THREE.Group();
  const boxes = [], ramps = [], islands = [], bridges = [], spawnPoints = [], pickupSpots = [];

  const COL = { floor: 0x7d8a63, floor2: 0x6c7955, metal: 0x8d9aac, metal2: 0x6f7b8c, hazard: 0xf2c230, wall: 0x8793a3, wall2: 0x7a8696, crate: 0xb07a3a, crate2: 0x8c5e28, sand: 0xc8b07a, barrel: 0x3f7fd0, red: 0xc0392b, pillar: 0x6a7482, ramp: 0xa5927a };

  // ---- solid block (visual + collision)
  function solid(minX, maxX, minZ, maxZ, bottom, top, color, o = {}) {
    boxes.push({ minX, maxX, minZ, maxZ, bottom, top });
    B.add(G.box(), color, { x: (minX + maxX) / 2, y: (bottom + top) / 2, z: (minZ + maxZ) / 2, sx: maxX - minX, sy: top - bottom, sz: maxZ - minZ, edges: o.edges !== false, jitter: 0.04 });
  }
  const deco = (g, color, p) => B.add(g, color, p);

  // ---- floor (visual); the walkable area is handled in heightAt
  deco(G.box(), COL.floor, { x: 0, y: -1, z: 0, sx: 96, sy: 2, sz: 42, edges: true });
  for (let i = -44; i <= 44; i += 8) for (let j = -18; j <= 18; j += 8) if (((i + j) / 8) % 2 === 0) deco(G.box(), COL.floor2, { x: i, y: 0.02, z: j, sx: 8, sy: 0.06, sz: 8, jitter: 0.02 });
  deco(G.box(), 0xd9d2a6, { x: 0, y: 0.05, z: 0, sx: 90, sy: 0.05, sz: 0.5, jitter: 0 });

  // ---- outer walls (tall, so nobody leaves the arena)
  solid(-52, -46, -24, 24, -3, 24, COL.wall); solid(46, 52, -24, 24, -3, 24, COL.wall);
  solid(-52, 52, -24, -20, -3, 24, COL.wall2); solid(-52, 52, 20, 24, -3, 24, COL.wall2);
  for (const sx of [-1, 1]) for (let y = 4; y < 23; y += 7) deco(G.box(), COL.hazard, { x: sx * 45.9, y, z: 0, sx: 0.2, sy: 0.6, sz: 40, jitter: 0 });
  for (const sz of [-1, 1]) for (let y = 4; y < 23; y += 7) deco(G.box(), COL.hazard, { x: 0, y, z: sz * 19.9, sx: 92, sy: 0.6, sz: 0.2, jitter: 0 });

  // ---- platform helper: slab + hazard rim + pillars
  function platform(x0, x1, z0, z1, y, withPillars = true) {
    solid(x0, x1, z0, z1, y - 1.2, y, COL.metal);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    deco(G.box(), COL.hazard, { x: cx, y: y + 0.03, z: z0 + 0.25, sx: w, sy: 0.07, sz: 0.4, jitter: 0 });
    deco(G.box(), COL.hazard, { x: cx, y: y + 0.03, z: z1 - 0.25, sx: w, sy: 0.07, sz: 0.4, jitter: 0 });
    deco(G.box(), COL.metal2, { x: cx, y: y - 1.5, z: cz, sx: w - 1, sy: 0.6, sz: d - 1 });
    if (withPillars) for (const px of [x0 + 1, x1 - 1]) for (const pz of [z0 + 1, z1 - 1]) deco(G.cyl(8), COL.pillar, { x: px, y: (y - 1.2) / 2, z: pz, sx: 0.55, sy: y - 1.2, sz: 0.55, edges: false });
  }
  // ---- ramp helper (walkable)
  function ramp(x0, y0, z0, x1, y1, z1, w) {
    const L = Math.hypot(x1 - x0, z1 - z0);
    ramps.push({ x0, y0, z0, x1, y1, z1, w, L });
    const hl = Math.hypot(L, y1 - y0);
    deco(G.box(), COL.ramp, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 - 0.3, z: (z0 + z1) / 2, sx: hl, sy: 0.6, sz: w, ry: Math.atan2(-(z1 - z0), x1 - x0), rz: Math.atan2(y1 - y0, L) });
    for (const sd of [-1, 1]) deco(G.box(), COL.hazard, { x: (x0 + x1) / 2 - Math.sin(Math.atan2(-(z1 - z0), x1 - x0)) * 0, y: (y0 + y1) / 2 + 0.02, z: (z0 + z1) / 2 + sd * (w / 2 - 0.2), sx: hl, sy: 0.05, sz: 0.3, ry: Math.atan2(-(z1 - z0), x1 - x0), rz: Math.atan2(y1 - y0, L), jitter: 0 });
    return L;
  }

  for (const s of [-1, 1]) {
    platform(s > 0 ? 34 : -46, s > 0 ? 46 : -34, -19.5, 19.5, 5);                   // side towers (y=5)
    ramp(s * 22, 0, 0, s * 34, 5, 0, 10);                                            // ground ramp onto each tower
    platform(s > 0 ? 12 : -24, s > 0 ? 24 : -12, -12, 12, 9.5);                       // mid platforms (y=9.5)
    solid(s > 0 ? 44.8 : -46, s > 0 ? 46 : -44.8, -19.5, 19.5, 5, 9, COL.wall2);        // little back screen on tower
    // low cover on the ground
    solid(s * 6 - 1.5, s * 6 + 1.5, -9.5, -6.5, 0, 2, COL.crate); solid(s * 6 - 1.5, s * 6 + 1.5, 6.5, 9.5, 0, 2, COL.crate);
    solid(s * 28 - 1, s * 28 + 1, -14, -9, 0, 1.5, COL.sand); solid(s * 28 - 1, s * 28 + 1, 9, 14, 0, 1.5, COL.sand);
    // tower cover walls
    solid(s * 40 - 0.6, s * 40 + 0.6, -12, -6, 5, 6.8, COL.crate2); solid(s * 40 - 0.6, s * 40 + 0.6, 6, 12, 5, 6.8, COL.crate2);
    // barrels
    for (const [bx, bz] of [[s * 16, -16], [s * 16, 16], [s * 31, 0]]) deco(G.cyl(10), COL.barrel, { x: bx, y: 0.7, z: bz, sx: 0.7, sy: 1.4, sz: 0.7 });
    // lamp posts
    deco(G.cyl(6), COL.pillar, { x: s * 20, y: 2.2, z: 0, sx: 0.13, sy: 4.4, sz: 0.13, edges: false }); deco(G.sph(), 0xfff2b0, { x: s * 20, y: 4.5, z: 0, sx: 0.4, sy: 0.4, sz: 0.4, jitter: 0 });
  }
  // ---- centre sky-bridge (y=13) with rails + tall centre cover on the ground
  platform(-10, 10, -6, 6, 13.5, false);
  for (const pz of [-6.6, 6.6]) solid(-10, 10, pz - 0.3, pz + 0.3, 13.5, 14.7, COL.metal2, { edges: false });
  solid(-1.2, 1.2, -1.2, 1.2, 0, 11.8, COL.pillar);                                   // central column holding the sky-bridge
  solid(-3, 3, -3, 3, 0, 1.3, COL.crate);
  // flags
  for (const [fx, c] of [[-40, 0x2d6cdf], [40, 0xc0392b]]) { deco(G.cyl(6), COL.pillar, { x: fx, y: 8.6, z: -17, sx: 0.08, sy: 7, sz: 0.08, edges: false }); deco(G.box(), c, { x: fx + 0.8, y: 11.2, z: -17, sx: 1.6, sy: 1.0, sz: 0.06, jitter: 0 }); }

  // ---- navigation zones for bots
  const Z = (name, x, z, r, y) => { islands.push({ name, x, z, r, y }); return islands.length - 1; };
  const F = Z('floor', 0, 0, 50, 0), AL = Z('tower', -40, 0, 14, 5), AR = Z('tower', 40, 0, 14, 5), BL = Z('mid', -18, 0, 12, 9.5), BR = Z('mid', 18, 0, 12, 9.5), C = Z('sky', 0, 0, 9, 13.5);
  const link = (ia, ib, a, b, ramp) => { const L = Math.max(0.5, Math.hypot(b[0] - a[0], b[2] - a[2])); bridges.push({ x0: a[0], y0: a[1], z0: a[2], x1: b[0], y1: b[1], z1: b[2], w: 1, L, ia, ib, ramp: !!ramp }); };
  link(F, AL, [-22, 0, 0], [-34, 5, 0], true); link(F, AR, [22, 0, 0], [34, 5, 0], true);
  link(F, BL, [-9, 0, 0], [-13.5, 9.5, 0]); link(F, BR, [9, 0, 0], [13.5, 9.5, 0]);
  link(AL, BL, [-32, 5, 0], [-22, 9.5, 0]); link(AR, BR, [32, 5, 0], [22, 9.5, 0]);
  link(BL, C, [-12.5, 9.5, 0], [-8, 13.5, 0]); link(BR, C, [12.5, 9.5, 0], [8, 13.5, 0]);

  // ---- spawns & pickups
  const sp = (x, y, z) => spawnPoints.push({ x, y, z, yaw: Math.atan2(-x, -z) });
  sp(-40, 5, -10); sp(-40, 5, 10); sp(40, 5, -10); sp(40, 5, 10); sp(-16, 0, 14); sp(16, 0, -14); sp(-18, 9.5, 0); sp(18, 9.5, 0);
  const ps = (x, y, z, kind) => pickupSpots.push({ x, y, z, kind });
  ps(0, 13.5, 0, 'weapon'); ps(-18, 9.5, 8, 'health'); ps(18, 9.5, -8, 'health'); ps(-42, 5, 0, 'ammo'); ps(42, 5, 0, 'ammo'); ps(0, 0, 12, 'fuel');
  ps(0, 0, -12, 'fuel'); ps(-31, 0, 14, 'grenade'); ps(31, 0, -14, 'grenade'); ps(-18, 9.5, -8, 'fuel'); ps(18, 9.5, 8, 'grenade'); ps(2, 1.3, 2, 'weapon');
  // (the weapon crate on the crate is at y=1.3)

  root.add(B.mesh({}, 0x1d242c));

  // ---- collision
  function heightAt(x, z, fromY = 1e9, stepUp = 0.7) {
    let best = -Infinity; const lim = fromY + stepUp;
    if (x >= -46 && x <= 46 && z >= -20 && z <= 20 && 0 <= lim) best = 0;
    for (const b of boxes) if (b.top <= lim && b.top > best && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) best = b.top;
    for (const b of ramps) {
      const t = ((x - b.x0) * (b.x1 - b.x0) + (z - b.z0) * (b.z1 - b.z0)) / (b.L * b.L);
      if (t < 0 || t > 1) continue;
      if (Math.abs((x - b.x0) * (b.z1 - b.z0) - (z - b.z0) * (b.x1 - b.x0)) / b.L > b.w / 2) continue;
      const h = b.y0 + (b.y1 - b.y0) * t;
      if (h <= lim && h > best) best = h;
    }
    return best;
  }
  function pushOut(p, radius = 0.45) {
    let moved = false;
    for (const b of boxes) {
      if (p.y + 0.7 >= b.top || p.y + 1.8 <= b.bottom) continue;
      const cx = Math.min(Math.max(p.x, b.minX), b.maxX), cz = Math.min(Math.max(p.z, b.minZ), b.maxZ);
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d >= radius) continue;
      if (d > 1e-6) { p.x += (dx / d) * (radius - d); p.z += (dz / d) * (radius - d); }
      else {
        const l = p.x - b.minX, r = b.maxX - p.x, f = p.z - b.minZ, k = b.maxZ - p.z, m = Math.min(l, r, f, k);
        if (m === l) p.x = b.minX - radius; else if (m === r) p.x = b.maxX + radius; else if (m === f) p.z = b.minZ - radius; else p.z = b.maxZ + radius;
      }
      moved = true;
    }
    return moved;
  }
  return { group: root, name: 'arena', enclosed: true, islands, bridges, obstacles: boxes, trees: [], spawnPoints, pickupSpots, fallY: -25, bounds: 52, heightAt, pushOut, ceiling: 60 };
}
