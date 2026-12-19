// Pooled particles, bullet tracers and explosions (no per-frame allocation of meshes).

export class Effects {
  constructor(THREE, scene, max = 220) {
    this.T = THREE;
    this.list = []; this.idx = 0; this.scale = max < 150 ? 0.5 : 1;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < max; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      m.visible = false; scene.add(m);
      this.list.push({ m, life: 0, max: 1, vel: new THREE.Vector3(), grav: 0, s0: 1, s1: 1, c0: new THREE.Color(), c1: new THREE.Color(), a0: 1, a1: 0, drag: 0 });
    }
    this.tr = [];
    const bg = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; scene.add(m); this.tr.push({ m, life: 0 });
    }
    this.tri = 0;
  }

  spawn(o) {
    const T = this.T, n = this.list.length;
    let p = null;
    for (let k = 0; k < n; k++) { const q = this.list[(this.idx + k) % n]; if (q.life <= 0) { p = q; this.idx = (this.idx + k + 1) % n; break; } }
    if (!p) { p = this.list[this.idx]; this.idx = (this.idx + 1) % n; }
    p.life = p.max = o.life ?? 0.5;
    p.m.position.copy(o.pos);
    if (o.vel) p.vel.copy(o.vel); else p.vel.set(0, 0, 0);
    p.grav = o.grav ?? 0; p.drag = o.drag ?? 0;
    p.s0 = o.s0 ?? 0.3; p.s1 = o.s1 ?? p.s0;
    p.c0.set(o.c0 ?? 0xffffff); p.c1.set(o.c1 ?? o.c0 ?? 0xffffff);
    p.a0 = o.a0 ?? 1; p.a1 = o.a1 ?? 0;
    p.m.material.blending = o.add ? T.AdditiveBlending : T.NormalBlending;
    p.m.scale.setScalar(p.s0); p.m.visible = true;
    return p;
  }

  tracer(a, b, color = 0xffffff, w = 0.05) {
    const t = this.tr[this.tri++ % this.tr.length];
    const len = a.distanceTo(b);
    if (len < 0.01) return;
    t.m.position.copy(a).add(b).multiplyScalar(0.5);
    t.m.lookAt(b); t.m.scale.set(w, w, len);
    t.m.material.color.set(color); t.m.material.opacity = 0.9;
    t.m.visible = true; t.life = 0.07;
  }

  muzzle(pos, color = 0xffe08a) { this.spawn({ pos, s0: 0.32, s1: 0.05, life: 0.06, c0: color, a0: 1, a1: 0, add: true }); }

  sparks(pos, color = 0xffe08a, n = 6, speed = 5) {
    const T = this.T; n = Math.max(1, Math.round(n * this.scale));
    for (let i = 0; i < n; i++) {
      this.spawn({ pos, vel: new T.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.2, (Math.random() - 0.5) * 2).multiplyScalar(speed), grav: 14, life: 0.25 + Math.random() * 0.25, s0: 0.07, s1: 0.01, c0: color, a0: 1, a1: 0, add: true });
    }
  }

  puff(pos, color, s0, s1, life, vel, a0 = 0.5) {
    this.spawn({ pos, vel, s0, s1, life, c0: color, c1: color, a0, a1: 0, drag: 1.2 });
  }

  jetSmoke(pos) {
    const T = this.T;
    this.spawn({ pos, vel: new T.Vector3((Math.random() - 0.5) * 0.8, -1.2 - Math.random(), (Math.random() - 0.5) * 0.8), s0: 0.14, s1: 0.5, life: 0.55, c0: 0xffd9a0, c1: 0x777777, a0: 0.7, a1: 0 });
  }

  explosion(pos, r) {
    const T = this.T, sc = this.scale;
    this.spawn({ pos, s0: r * 0.25, s1: r * 0.95, life: 0.42, c0: 0xfff2a0, c1: 0xff5a10, a0: 1, a1: 0, add: true });
    this.spawn({ pos, s0: r * 0.2, s1: r * 1.35, life: 0.16, c0: 0xffffff, c1: 0xffd080, a0: 0.9, a1: 0, add: true });
    for (let i = 0; i < Math.round(12 * sc); i++) {
      const v = new T.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.1, Math.random() - 0.5).normalize().multiplyScalar(6 + Math.random() * 8);
      this.spawn({ pos, vel: v, grav: 14, life: 0.5 + Math.random() * 0.4, s0: 0.13, s1: 0.02, c0: 0xffd34a, c1: 0xff5a1a, a0: 1, a1: 0, add: true });
    }
    for (let i = 0; i < Math.round(8 * sc); i++) {
      const p = pos.clone().add(new T.Vector3((Math.random() - 0.5) * r * 0.6, Math.random() * r * 0.3, (Math.random() - 0.5) * r * 0.6));
      this.spawn({ pos: p, vel: new T.Vector3((Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2), life: 1.2 + Math.random() * 0.8, s0: r * 0.25, s1: r * 0.8, c0: 0x555555, c1: 0x9a9a9a, a0: 0.55, a1: 0, drag: 0.8 });
    }
    for (let i = 0; i < Math.round(6 * sc); i++) {
      const v = new T.Vector3(Math.random() - 0.5, 0.8 + Math.random(), Math.random() - 0.5).normalize().multiplyScalar(5 + Math.random() * 6);
      this.spawn({ pos, vel: v, grav: 20, life: 0.8, s0: 0.12, s1: 0.1, c0: 0x6b4423, a0: 1, a1: 1 });
    }
  }

  update(dt) {
    for (const p of this.list) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.m.visible = false; continue; }
      const k = 1 - p.life / p.max;
      p.vel.y -= p.grav * dt;
      if (p.drag) p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.m.position.addScaledVector(p.vel, dt);
      p.m.scale.setScalar(p.s0 + (p.s1 - p.s0) * k);
      p.m.material.color.copy(p.c0).lerp(p.c1, k);
      p.m.material.opacity = p.a0 + (p.a1 - p.a0) * k;
    }
    for (const t of this.tr) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) t.m.visible = false; else t.m.material.opacity = Math.min(0.9, t.life * 14);
    }
  }
}
