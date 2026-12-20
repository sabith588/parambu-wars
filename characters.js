// Original cartoon fighters. Options (see ROSTER in data.js): skin, shirt, bottomStyle (mundu|lungi|saree|shorts|pants),
// bottom, border, hair, hairStyle (short|long|bun|braid|bald), hat (cap|towel|scarf), hatColor, mustache, glasses,
// flowers, apron, vest, stripes, sash, female, scale, build.
// Character faces +Z, feet at y=0. Hierarchy: root (game sets position/yaw) > body (lean/death) > parts.

export function createCharacter(THREE, opt = {}) {
  const C = {
    skin: 0xb9794c, shirt: 0x2d6cdf, bottom: 0xf6f0de, bottomStyle: 'mundu', border: 0xd4a21e, hair: 0x1a1008, hairStyle: 'short',
    hat: null, hatColor: 0xffffff, mustache: false, glasses: false, scale: 1, build: 1, flowers: false, apron: false, vest: false,
    stripes: null, sash: false, female: false, ...opt,
  };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  root.scale.set(C.scale * C.build, C.scale, C.scale * C.build);
  const flashMats = [];
  const mat = (color, o = {}) => {
    const { noFlash, ...rest } = o;
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...rest });
    if (!noFlash) flashMats.push(m);
    return m;
  };
  const add = (geo, m, parent, x = 0, y = 0, z = 0) => {
    const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me;
  };
  const cyl = (rt, rb, h, n = 8) => new THREE.CylinderGeometry(rt, rb, h, n);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const sph = (r, a = 10, b = 8) => new THREE.SphereGeometry(r, a, b);

  const skin = mat(C.skin), shirt = mat(C.shirt), sandal = mat(0x3a2616), cloth = mat(C.bottom);
  const legMat = C.bottomStyle === 'pants' ? cloth : skin;
  const armMat = C.vest ? skin : shirt;

  // legs
  const legs = [];
  for (const s of [1, -1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.15, 0.88, 0); body.add(hip);
    add(cyl(0.095, 0.085, 0.46), legMat, hip, 0, -0.23, 0);
    if (C.bottomStyle === 'shorts') add(cyl(0.115, 0.115, 0.28), cloth, hip, 0, -0.12, 0);
    const knee = new THREE.Group(); knee.position.set(0, -0.46, 0); hip.add(knee);
    add(cyl(0.08, 0.07, 0.42), legMat, knee, 0, -0.21, 0);
    add(box(0.15, 0.07, 0.27), sandal, knee, 0, -0.42, 0.05);
    legs.push({ hip, knee });
  }

  // lower garment
  const skirt = new THREE.Group(); body.add(skirt);
  if (C.bottomStyle === 'mundu' || C.bottomStyle === 'saree' || C.bottomStyle === 'lungi') {
    let m = cloth;
    if (C.bottomStyle === 'lungi') {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const x = cv.getContext('2d'), base = '#' + new THREE.Color(C.bottom).getHexString();
      x.fillStyle = base; x.fillRect(0, 0, 64, 64);
      x.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 64; i += 16) { x.fillRect(i, 0, 3, 64); x.fillRect(0, i, 64, 3); }
      x.fillStyle = 'rgba(0,0,0,0.28)'; for (let i = 8; i < 64; i += 16) { x.fillRect(i, 0, 5, 64); x.fillRect(0, i, 64, 5); }
      const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 1.2); tex.colorSpace = THREE.SRGBColorSpace;
      m = mat(0xffffff, { map: tex });
    }
    add(cyl(0.27, 0.41, 0.66, 14), m, skirt, 0, 0.8, 0);
    if (C.bottomStyle !== 'lungi') {
      const hem = add(new THREE.TorusGeometry(0.405, C.bottomStyle === 'saree' ? 0.05 : 0.03, 6, 16), mat(C.border), skirt, 0, 0.48, 0); hem.rotation.x = Math.PI / 2;
      add(box(0.1, 0.28, 0.04), mat(C.border), skirt, 0, 0.7, 0.36);
    }
    const belt = add(new THREE.TorusGeometry(0.275, 0.035, 6, 14), mat(0x7a3b1d), skirt, 0, 1.12, 0); belt.rotation.x = Math.PI / 2;
  } else if (C.bottomStyle === 'shorts' || C.bottomStyle === 'pants') {
    add(cyl(0.28, 0.3, 0.3, 12), cloth, skirt, 0, 1.0, 0);
  }

  // torso
  const torso = new THREE.Group(); torso.position.y = 1.1; body.add(torso);
  const tw = C.female ? 0.44 : 0.5;
  add(box(tw, 0.58, 0.3), shirt, torso, 0, 0.29, 0);
  if (C.stripes != null) { const st = mat(C.stripes); for (const x of [-0.11, 0.11]) add(box(0.07, 0.585, 0.304), st, torso, x, 0.29, 0); }
  if (C.apron) { add(box(0.4, 0.45, 0.04), mat(0xffffff), torso, 0, 0.2, 0.16); add(box(0.5, 0.04, 0.32), mat(0xdddddd), torso, 0, 0.32, 0); }
  if (C.sash) { const sa = add(box(0.7, 0.09, 0.34), mat(C.border), torso, 0, 0.3, 0); sa.rotation.z = 0.95; }
  add(cyl(0.07, 0.08, 0.1), skin, torso, 0, 0.62, 0);

  // head
  const head = new THREE.Group(); head.position.set(0, 0.84, 0); torso.add(head);
  const hs = add(sph(0.24, 12, 10), skin, head, 0, 0, 0); hs.scale.y = 1.08;
  const hairMat = mat(C.hair);
  if (C.hairStyle !== 'bald') {
    const hair = add(new THREE.SphereGeometry(0.255, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat, head, 0, 0.03, -0.01); hair.rotation.x = -0.25;
  }
  if (C.hairStyle === 'long') add(box(0.4, 0.5, 0.1), hairMat, head, 0, -0.18, -0.2);
  if (C.hairStyle === 'bun') add(sph(0.11, 8, 6), hairMat, head, 0, 0.22, -0.14);
  if (C.bighead) head.scale.setScalar(C.bighead);
  const flowerSpots = [];
  if (C.hairStyle === 'braid') {
    for (let i = 0; i < 5; i++) { add(sph(0.075 - i * 0.008, 7, 5), hairMat, head, 0, -0.08 - i * 0.14, -0.25 - i * 0.015); flowerSpots.push([0, -0.08 - i * 0.14, -0.31]); }
  }
  if (C.hairStyle === 'bun') flowerSpots.push([0.07, 0.24, -0.2], [-0.07, 0.2, -0.22]);
  if (C.flowers) for (const [x, y, z] of flowerSpots) add(sph(0.032, 5, 4), mat(0xffffff, { noFlash: true }), head, x, y, z);
  for (const s of [1, -1]) {
    add(sph(0.047, 8, 6), mat(0xffffff, { noFlash: true }), head, s * 0.09, 0.04, 0.205);
    add(sph(0.026, 6, 5), mat(0x000000, { noFlash: true }), head, s * 0.09, 0.04, 0.245);
    add(box(0.1, 0.022, 0.03), hairMat, head, s * 0.09, 0.115, 0.215);
    add(sph(0.05, 6, 5), skin, head, s * 0.235, 0, 0);
  }
  add(sph(0.04, 6, 5), skin, head, 0, -0.02, 0.24);
  if (C.female) add(box(0.07, 0.022, 0.03), mat(0xc2384f), head, 0, -0.085, 0.235);
  if (C.mustache) add(box(0.17, 0.03, 0.05), hairMat, head, 0, -0.075, 0.225);
  if (C.glasses) {
    for (const s of [1, -1]) add(new THREE.TorusGeometry(0.062, 0.011, 5, 12), mat(0x222222, { noFlash: true }), head, s * 0.09, 0.04, 0.255);
    add(box(0.05, 0.01, 0.01), mat(0x222222, { noFlash: true }), head, 0, 0.05, 0.258);
  }
  if (C.hat === 'helmet') {
    // chunky army helmet with a goggle visor (original trooper look)
    const hm = mat(C.hatColor);
    add(new THREE.SphereGeometry(0.3, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.58), hm, head, 0, 0.03, -0.01);
    add(new THREE.TorusGeometry(0.29, 0.03, 6, 16), mat(0x2b2b2b), head, 0, 0.0, -0.01).rotation.x = Math.PI / 2;
    add(box(0.46, 0.09, 0.08), mat(0x1c1c1c, { noFlash: true }), head, 0, 0.06, 0.24);
    add(box(0.4, 0.07, 0.03), mat(0x5ad1ff, { noFlash: true, emissive: 0x1a5f8a }), head, 0, 0.06, 0.285);
    for (const sd of [1, -1]) add(box(0.04, 0.2, 0.05), mat(0x2b2b2b), head, sd * 0.24, -0.1, 0.06);
    add(box(0.18, 0.03, 0.03), mat(0x2b2b2b), head, 0, -0.17, 0.24);
  } else if (C.hat === 'cap') {
    const cap = add(new THREE.SphereGeometry(0.265, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(C.hatColor), head, 0, 0.05, 0);
    cap.rotation.x = -0.12;
    add(box(0.27, 0.025, 0.17), mat(C.hatColor), head, 0, 0.1, 0.27);
  } else if (C.hat === 'towel') {
    const t = add(new THREE.TorusGeometry(0.235, 0.065, 6, 14), mat(C.hatColor), head, 0, 0.12, 0); t.rotation.x = Math.PI / 2;
    add(sph(0.2, 8, 6), mat(C.hatColor), head, 0, 0.18, -0.02).scale.y = 0.7;
    add(sph(0.07, 6, 5), mat(C.hatColor), head, 0.2, 0.1, 0.1);
  } else if (C.hat === 'scarf') {
    add(new THREE.SphereGeometry(0.27, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(C.hatColor), head, 0, 0.03, -0.01).rotation.x = -0.2;
    add(sph(0.07, 6, 5), mat(C.hatColor), head, 0, 0.0, -0.27);
    add(box(0.06, 0.2, 0.03), mat(C.hatColor), head, 0.05, -0.12, -0.28);
  }

  // jetpack
  const pack = new THREE.Group(); pack.position.set(0, 0.3, -0.22); torso.add(pack);
  const metal = mat(0x3d4350, { metalness: 0.4 });
  add(box(0.4, 0.4, 0.08), mat(0x7a4a22), pack, 0, 0, 0.02);
  const flames = [];
  for (const s of [1, -1]) {
    add(cyl(0.085, 0.085, 0.46, 10), metal, pack, s * 0.12, 0, -0.07);
    add(new THREE.ConeGeometry(0.085, 0.14, 10), mat(0xff7a1a), pack, s * 0.12, 0.3, -0.07);
    add(cyl(0.06, 0.075, 0.08, 8), mat(0x222222), pack, s * 0.12, -0.27, -0.07);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.55, 8), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    fl.position.set(s * 0.12, -0.57, -0.07); fl.rotation.x = Math.PI; fl.visible = false; pack.add(fl);
    flames.push(fl);
  }
  const jetPoint = new THREE.Object3D(); jetPoint.position.set(0, -0.35, -0.07); pack.add(jetPoint);

  // arms
  function makeArm(side) {
    const sh = new THREE.Group(); sh.position.set(side * (tw / 2 + 0.08), 0.5, 0); sh.rotation.order = 'YXZ'; torso.add(sh);
    add(sph(0.085, 8, 6), armMat, sh);
    add(cyl(0.075, 0.065, 0.3), armMat, sh, 0, -0.15, 0);
    const el = new THREE.Group(); el.position.y = -0.3; sh.add(el);
    add(cyl(0.06, 0.055, 0.27), skin, el, 0, -0.135, 0);
    add(sph(0.068, 8, 6), skin, el, 0, -0.29, 0);
    return { sh, el };
  }
  const rArm = makeArm(-1), lArm = makeArm(1);

  // guns (barrel along +Z, grip at origin)
  const mount = new THREE.Group(); mount.position.set(0, -0.29, 0); mount.rotation.x = Math.PI / 2; rArm.el.add(mount);
  const guns = [];
  const gunGroup = () => { const g = new THREE.Group(); g.visible = false; mount.add(g); return g; };
  { // 0 water blaster
    const g = gunGroup();
    add(box(0.09, 0.13, 0.44), mat(0x1f8fd0), g, 0, 0, 0.12);
    const tank = add(cyl(0.07, 0.07, 0.32, 10), mat(0x7fe0ff, { transparent: true, opacity: 0.85 }), g, 0, 0.13, 0.12); tank.rotation.x = Math.PI / 2;
    const bar = add(cyl(0.03, 0.03, 0.3, 8), mat(0x333333), g, 0, 0.01, 0.46); bar.rotation.x = Math.PI / 2;
    add(box(0.07, 0.16, 0.08), mat(0x144f78), g, 0, -0.12, -0.02);
    add(box(0.1, 0.05, 0.12), mat(0xffd23f), g, 0, 0.09, 0.3);
    const mz = new THREE.Object3D(); mz.position.set(0, 0.01, 0.63); g.add(mz);
    guns.push({ g, muzzle: mz });
  }
  { // 1 coconut launcher
    const g = gunGroup();
    const tube = add(cyl(0.085, 0.085, 0.64, 10), mat(0x7a4a22), g, 0, 0.02, 0.22); tube.rotation.x = Math.PI / 2;
    add(sph(0.125, 9, 7), mat(0x4b2e17), g, 0, 0.02, 0.58);
    for (const [x, y] of [[-0.04, 0.05], [0.04, 0.05], [0, -0.02]]) add(sph(0.022, 5, 4), mat(0x1a0f08), g, x, y + 0.02, 0.69);
    add(new THREE.TorusGeometry(0.088, 0.018, 6, 12), mat(0xd4a21e), g, 0, 0.02, 0.1);
    add(box(0.07, 0.17, 0.08), mat(0x4b2e17), g, 0, -0.13, 0.02);
    const mz = new THREE.Object3D(); mz.position.set(0, 0.02, 0.72); g.add(mz);
    guns.push({ g, muzzle: mz });
  }
  { // 2 firecracker rocket
    const g = gunGroup();
    const tube = add(cyl(0.09, 0.09, 0.72, 10), mat(0xc0392b), g, 0, 0.03, 0.25); tube.rotation.x = Math.PI / 2;
    for (const z of [0.0, 0.2, 0.4]) add(new THREE.TorusGeometry(0.093, 0.016, 5, 12), mat(0xffd23f), g, 0, 0.03, z);
    const nose = add(new THREE.ConeGeometry(0.1, 0.2, 10), mat(0xffd23f), g, 0, 0.03, 0.7); nose.rotation.x = Math.PI / 2;
    add(cyl(0.012, 0.012, 0.16, 5), mat(0x222222), g, 0, 0.14, -0.14);
    add(box(0.07, 0.17, 0.08), mat(0x222222), g, 0, -0.13, 0.02);
    const mz = new THREE.Object3D(); mz.position.set(0, 0.03, 0.82); g.add(mz);
    guns.push({ g, muzzle: mz });
  }

  const ch = {
    root, body, torso, head, legs, rArm, lArm, mount, guns, flames, jetPoint, flashMats, scale: C.scale,
    t: Math.random() * 10, phase: 0, deadT: 0, flash: 0, weapon: 0,
    setWeapon(i) { ch.weapon = i; guns.forEach((g, k) => { g.g.visible = k === i; }); },
    muzzle(i = ch.weapon) { return guns[i].muzzle; },
    setFlash(v) { ch.flash = v; for (const m of flashMats) m.emissive.setRGB(v * 0.9, v * 0.05, v * 0.05); },
  };
  ch.setWeapon(0);
  return ch;
}

// s = { speed, onGround, thrusting, pitch, kick, reloadP (-1 none), throwP (-1 none), moveFwd, moveRight, dead, vy }
export function animateCharacter(ch, s, dt) {
  ch.t += dt;
  const T = ch.t, { legs, rArm, lArm, torso, head, body, mount } = ch;
  if (s.dead) {
    ch.deadT = Math.min(1, ch.deadT + dt * 2.0);
    const e = 1 - (1 - ch.deadT) * (1 - ch.deadT);
    body.rotation.x = -e * 1.45; body.position.y = 0.2 * e; body.rotation.z = 0;
    rArm.sh.rotation.x += (-0.2 - rArm.sh.rotation.x) * 0.2; lArm.sh.rotation.x += (0.3 - lArm.sh.rotation.x) * 0.2;
    for (const f of ch.flames) f.visible = false;
    return;
  }
  ch.deadT = 0;

  const run = s.onGround ? Math.min(1, s.speed / 7) : 0;
  ch.phase += dt * s.speed * 1.35 * (s.onGround ? 1 : 0.15);
  const dir = s.moveFwd < -0.3 ? -1 : 1;
  const sw = Math.sin(ch.phase) * 0.95 * run * dir;
  if (s.onGround) {
    legs[0].hip.rotation.x = sw; legs[1].hip.rotation.x = -sw;
    legs[0].knee.rotation.x = Math.max(0, -Math.cos(ch.phase)) * 0.9 * run;
    legs[1].knee.rotation.x = Math.max(0, Math.cos(ch.phase)) * 0.9 * run;
  } else if (s.thrusting) {
    legs[0].hip.rotation.x = 0.1 + Math.sin(T * 9) * 0.05; legs[1].hip.rotation.x = -0.05 + Math.sin(T * 8) * 0.05;
    legs[0].knee.rotation.x = 0.25; legs[1].knee.rotation.x = 0.35;
  } else {
    const up = s.vy > 0 ? 1 : 0;
    legs[0].hip.rotation.x = 0.55 * up + 0.15; legs[1].hip.rotation.x = -0.25 * up;
    legs[0].knee.rotation.x = 0.8 * up + 0.2; legs[1].knee.rotation.x = 0.3 + 0.3 * up;
  }
  body.position.y = s.onGround ? Math.abs(Math.sin(ch.phase)) * 0.06 * run : 0;
  const leanF = (s.thrusting ? 0.2 : 0.07 * run) * Math.sign(s.moveFwd || 0.001) * Math.min(1, Math.abs(s.moveFwd) + 0.3);
  const k = Math.min(1, dt * 10);
  body.rotation.x += (leanF - body.rotation.x) * k;
  body.rotation.z += (-s.moveRight * (s.onGround ? 0.06 : 0.14) * Math.min(1, s.speed / 6) - body.rotation.z) * k;
  torso.scale.y = 1 + Math.sin(T * 2.4) * 0.012; head.position.y = 0.84 + Math.sin(T * 2.4) * 0.006;
  torso.rotation.x = -s.pitch * 0.15; head.rotation.x = -s.pitch * 0.6;

  const base = -Math.PI / 2 - s.pitch * 0.9;
  let rx = base + s.kick * 0.28, ry = 0.2, lx = base, ly = -0.75;
  mount.position.set(0, -0.29, -s.kick * 0.12);
  ch.guns.forEach((g, i) => { g.g.visible = i === ch.weapon && s.throwP < 0; });
  if (s.reloadP >= 0) {
    const q = Math.sin(s.reloadP * Math.PI);
    rx += q * 0.5; lx = base + q * 0.7; ly = -0.6; mount.rotation.z = q * 0.6;
  } else mount.rotation.z = 0;
  if (s.throwP >= 0) {
    const p = s.throwP;
    rx = p < 0.4 ? -Math.PI / 2 + (-2.6 + Math.PI / 2) * (p / 0.4) : -2.6 + 2.3 * Math.min(1, (p - 0.4) / 0.25);
    ry = 0; ly = -0.5;
  }
  rArm.sh.rotation.set(rx, ry, 0); lArm.sh.rotation.set(lx, ly, 0);
  if (s.moveFwd !== 0 && s.onGround && s.throwP < 0) { const b = Math.sin(ch.phase * 2) * 0.03 * run; rArm.sh.rotation.x += b; lArm.sh.rotation.x -= b; }

  for (const fl of ch.flames) { fl.visible = s.thrusting; if (s.thrusting) fl.scale.set(1, 0.8 + Math.random() * 0.6, 1); }
}
