// Parambu Wars: main game (solo + online). Three.js only, no game engine.
// Online model: the room host's browser runs the bots, pickups and match clock. Every player simulates their own
// fighter and reports hits to the victim, so the game feels responsive and the server stays a tiny relay.
import * as THREE from 'three';
import { buildMap, setupSky } from './map.js';
import { buildArena } from './arena.js';
import { createCharacter, animateCharacter } from './characters.js';
import { createCoconutBomb, createSmokePot, createChayaPickup, createFuelPickup, createAmmoPickup, animatePickup } from './models.js';
import { Sound } from './audio.js';
import { Effects } from './effects.js';
import { initUI, profile } from './ui.js';
import { WEAPONS, GRENADES, DIFF, ROSTER, KO_MSGS, DEATH_MSGS, STREAK_MSGS, lookOpts, makeBots } from './data.js';

const Q = new URLSearchParams(location.search);
const MOBILE = Q.has('mobile') ? Q.get('mobile') !== '0' : (matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent));
const NORENDER = Q.has('norender');
const $ = id => document.getElementById(id);
const V3 = THREE.Vector3;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fwd = (yaw, pitch) => new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const randn = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
document.body.classList.toggle('is-touch', MOBILE);

// ------------------------------------------------------------------ three.js setup
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let gfx = 'auto'; try { gfx = localStorage.getItem('pw_gfx') || 'auto'; } catch (e) { /* ignore */ }
if (Q.has('gfx')) gfx = Q.get('gfx');
const GFX = { low: { pr: 0.75, shadow: 0, fx: 90 }, med: { pr: 1.25, shadow: 1024, fx: 140 }, high: { pr: 2, shadow: 2048, fx: 240 } };
const gfxLevel = () => (gfx === 'auto' ? (MOBILE ? 'med' : 'high') : gfx);
let prCap = 1, prNow = 1;
function applyGfx() {
  const q = GFX[gfxLevel()]; prCap = Math.min(devicePixelRatio || 1, q.pr); prNow = prCap;
  renderer.setPixelRatio(prNow); renderer.setSize(innerWidth, innerHeight);
  if (typeof sky !== 'undefined') {
    sky.sun.castShadow = q.shadow > 0;
    if (q.shadow) { if (sky.sun.shadow.mapSize.x !== q.shadow) { sky.sun.shadow.mapSize.set(q.shadow, q.shadow); if (sky.sun.shadow.map) { sky.sun.shadow.map.dispose(); sky.sun.shadow.map = null; } } }
  }
  const b = $('gfxBtn'); if (b) b.textContent = '⚙ ' + ({ auto: 'Auto', low: 'Low', med: 'Medium', high: 'High' })[gfx];
}
let frameAcc = 0, frameN = 0;
function adaptRes(dt) { // dynamic resolution: drop pixel ratio when slow, restore when fast
  if (gfx !== 'auto' || NORENDER) return;
  frameAcc += dt; frameN++;
  if (frameAcc < 2) return;
  const avg = frameAcc / frameN; frameAcc = 0; frameN = 0;
  let n = prNow;
  if (avg > 0.028) n = Math.max(0.5, prNow - 0.15); else if (avg < 0.019) n = Math.min(prCap, prNow + 0.1);
  if (Math.abs(n - prNow) > 0.01) { prNow = n; renderer.setPixelRatio(prNow); renderer.setSize(innerWidth, innerHeight); }
}
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 2000);
const maps = { island: buildMap(THREE), arena: null };
let map = maps.island, curMap = 'island';
scene.add(map.group);
const sky = setupSky(THREE, scene, { shadowSize: MOBILE ? 1024 : 2048 });
applyGfx();
const fx = new Effects(THREE, scene, MOBILE ? 120 : 240);
const sound = new Sound();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ------------------------------------------------------------------ world queries
let boxes = map.obstacles, circles = map.trees;
function pointSolid(x, y, z) {
  for (const b of boxes) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && y >= b.bottom && y <= b.top) return true;
  for (const c of circles) { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < c.r * c.r && y <= c.top && y >= c.top - 14) return true; }
  const s = map.heightAt(x, z, y + 0.4, 0);
  return s > -Infinity && y <= s + 0.05;
}
function worldRay(ox, oy, oz, dx, dy, dz, max) {
  for (let t = 0.25; t <= max; t += 0.4) if (pointSolid(ox + dx * t, oy + dy * t, oz + dz * t)) return t;
  return Infinity;
}
function raySphere(o, d, cx, cy, cz, r) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r, disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : Infinity;
}

// ------------------------------------------------------------------ state
const S = {
  mode: 'menu', online: false, net: null, myId: 'me', hostId: 'me', isHost: true, settings: { bots: 4, time: 180, diff: 'medium' }, diff: 'medium',
  time: 180, over: false, paused: false, shake: 0, t: 0, sendT: 0, clkT: 0, seed: 1, pid: 0,
};
let actors = [], me = null, projectiles = [], smokes = [], pickups = [];
const byId = new Map();
let camYaw = 0, camPitch = 0.1, camDist = 4.3;
const keys = {};
const inp = { fire: false, gAim: false, joyX: 0, joyY: 0, jump: false };
const lookDir = new V3();
const send = (d, to) => { if (S.online && S.net) S.net.relay(d, to); };
const ownerOf = a => (a.kind === 'bot' ? S.hostId : a.id);

// ------------------------------------------------------------------ actors
function makeActor(id, name, look, kind, sim) {
  const ch = createCharacter(THREE, lookOpts(look));
  scene.add(ch.root); ch.root.visible = false;
  const a = {
    id, name, look, kind, sim, ch, pos: new V3(), vel: new V3(), tpos: new V3(), yaw: 0, vyaw: 0, tyaw: 0, pitch: 0, onGround: true, airT: 0, hp: 100, fuel: 100, fuelDelay: 0,
    alive: false, seen: false, wp: WEAPONS.map(() => ({ owned: false, mag: 0, reserve: 0 })), cur: 0, gren: { bomb: 2, smoke: 1 }, gtype: 'bomb',
    kos: 0, deaths: 0, streak: 0, invuln: 0, respawnT: 0, flash: 0, fireCd: 0, reloadT: 0, throwT: -1, pending: null, kick: 0, lastAttacker: null, lastHurtT: -99,
    input: { mx: 0, mz: 0, jump: false, jet: false }, thrusting: false, speed: 0, moveF: 0, moveR: 0, ai: null, rp: -1, tp: -1, lastGrounded: true,
  };
  actors.push(a); byId.set(id, a);
  return a;
}
function giveLoadout(a) {
  a.wp.forEach(w => { w.owned = false; w.mag = 0; w.reserve = 0; });
  a.wp[0] = { owned: true, mag: WEAPONS[0].mag, reserve: WEAPONS[0].reserve };
  a.cur = 0; a.ch.setWeapon(0); a.gren = { bomb: a.kind === 'bot' ? 99 : 2, smoke: a.kind === 'bot' ? 0 : 1 }; a.gtype = 'bomb'; a.reloadT = 0; a.throwT = -1; a.pending = null;
}
function spawnActor(a, fixedIdx) {
  let best = [], list = map.spawnPoints.map(sp => {
    let md = 1e9; for (const o of actors) if (o !== a && o.alive) md = Math.min(md, Math.hypot(o.pos.x - sp.x, o.pos.z - sp.z) + Math.abs(o.pos.y - sp.y));
    return { sp, md };
  }).sort((p, q) => q.md - p.md);
  best = list.slice(0, 3); const pick = fixedIdx !== undefined ? map.spawnPoints[fixedIdx % map.spawnPoints.length] : best[Math.floor(Math.random() * best.length)].sp;
  a.pos.set(pick.x, pick.y, pick.z); a.tpos.copy(a.pos); a.vel.set(0, 0, 0);
  a.yaw = a.tyaw = pick.yaw; a.vyaw = pick.yaw; a.pitch = 0; a.hp = 100; a.fuel = 100; a.alive = true; a.invuln = 3; a.onGround = true; a.flash = 0; a.streak = 0;
  a.spawned = true; a.ch.root.visible = true; a.ch.body.rotation.set(0, 0, 0); a.ch.body.position.y = 0; a.ch.deadT = 0; a.ch.setFlash(0);
  giveLoadout(a);
  if (a === me) { camYaw = pick.yaw; camPitch = 0.1; }
  if (a.ai) { a.ai.target = null; a.ai.route = []; a.ai.goal = null; }
}

// ------------------------------------------------------------------ rays against actors
function castRay(o, d, max, ignore) {
  let best = worldRay(o.x, o.y, o.z, d.x, d.y, d.z, max), hitA = null, head = false;
  for (const a of actors) {
    if (a === ignore || !a.alive || !a.spawned) continue;
    const s = a.ch.scale;
    let t = raySphere(o, d, a.pos.x, a.pos.y + 0.85 * s, a.pos.z, 0.62 * s);
    if (t < best && t <= max) { best = t; hitA = a; head = false; }
    t = raySphere(o, d, a.pos.x, a.pos.y + 1.62 * s, a.pos.z, 0.27 * s);
    if (t < best && t <= max) { best = t; hitA = a; head = true; }
  }
  return { dist: best, actor: hitA, head };
}
const eyeOf = a => new V3(a.pos.x, a.pos.y + 1.5 * a.ch.scale, a.pos.z);
const chestOf = a => new V3(a.pos.x, a.pos.y + 0.95 * a.ch.scale, a.pos.z);

// ------------------------------------------------------------------ damage, kills
function hitmark(head) {
  const c = $('crosshair'); c.classList.add(head ? 'head' : 'hit'); clearTimeout(hitmark.t);
  hitmark.t = setTimeout(() => c.classList.remove('hit', 'head'), 130);
  sound.play('hit', 0.8);
}
function dealDamage(v, amt, att, o = {}) {
  if (!v.alive || S.over || amt <= 0) return;
  if (att === me && v !== me) hitmark(o.head);
  if (v.sim) applyDamage(v, amt, att, o);
  else send({ k: 'hit', v: v.id, a: att ? att.id : null, d: Math.round(amt), w: o.w, h: o.head ? 1 : 0, kn: o.kn ? [+o.kn.x.toFixed(1), +o.kn.y.toFixed(1), +o.kn.z.toFixed(1)] : undefined }, ownerOf(v));
}
function applyDamage(v, amt, att, o = {}) {
  if (!v.alive || v.invuln > 0 || S.over) return;
  v.hp -= amt; v.lastAttacker = att ? att.id : null; v.lastHurtT = S.t; v.flash = 1;
  if (o.kn) v.vel.add(o.kn);
  if (v === me) { $('dmg').style.opacity = clamp(0.4 + amt / 60, 0.4, 1); setTimeout(() => { $('dmg').style.opacity = 0; }, 140); sound.play('hurt', 0.8); if (v.hp > 0 && S.t - (applyDamage.vt || -9) > 0.9) { applyDamage.vt = S.t; sound.voice('ouch', 0.8, !!(ROSTER[(v.look && v.look.c) | 0] || ROSTER[0]).opts.female); } S.shake = Math.max(S.shake, 0.25); }
  if (v.hp <= 0) { v.hp = 0; const m = { k: 'kill', v: v.id, a: att ? att.id : null, w: o.w || 'fall' }; handleKill(m); send(m); }
}
function handleKill(m) {
  const v = byId.get(m.v); if (!v || !v.alive) return;
  const att = m.a ? byId.get(m.a) : null;
  v.alive = false; v.deaths++; v.streak = 0; v.respawnT = v.kind === 'bot' ? 4 : 3; v.thrusting = false; v.hp = 0;
  v.reloadT = 0; v.throwT = -1; v.pending = null;
  if (att && att !== v) { att.kos++; att.streak++; }
  const wdef = WEAPONS.find(w => w.id === m.w);
  const icon = wdef ? wdef.icon : m.w === 'bomb' ? '🥥' : m.w === 'fall' ? '🕳️' : '💥';
  const row = document.createElement('div');
  row.className = (att === me || v === me) ? 'me' : '';
  row.textContent = att && att !== v ? `${att.name} ${icon} ${v.name}` : `${v.name} ${icon} fell`;
  $('feed').prepend(row); setTimeout(() => row.remove(), 6000); while ($('feed').children.length > 5) $('feed').lastChild.remove();
  fx.explosion(new V3(v.pos.x, v.pos.y + 0.8, v.pos.z), 1.0);
  const near = clamp(1 - camera.position.distanceTo(v.pos) / 70, 0, 1);
  sound.play('die', 0.5 * near);
  { const fem = !!(ROSTER[(v.look && v.look.c) | 0] || ROSTER[0]).opts.female; if (m.w === 'fall') sound.voice('scream', Math.max(near, v === me ? 1 : 0), fem); else sound.voice('ayyo', Math.max(near, v === me ? 1 : 0), fem); }
  if (v === me) {
    const [ml, en] = DEATH_MSGS[Math.floor(Math.random() * DEATH_MSGS.length)];
    popup(ml, att && att !== v ? `${att.name} got you · ${en}` : en); sound.play('die');
    me.input.mx = me.input.mz = 0; inp.gAim = false;
  }
  if (att === me && v !== me) {
    const [ml, en] = KO_MSGS[Math.floor(Math.random() * KO_MSGS.length)];
    const st = STREAK_MSGS[att.streak];
    popup(st ? st[0] : ml, st ? st[1] : `${en} · ${v.name}`); sound.play('ko'); if (!sound.say(st ? st[0] : ml)) sound.voice(Math.random() < 0.5 ? 'adipoli' : 'cheer', 0.9, !!(ROSTER[(me.look && me.look.c) | 0] || ROSTER[0]).opts.female);
  }
}
function popup(main, sub) {
  const box = $('msg'); box.innerHTML = '';
  const d = document.createElement('div'); d.textContent = main;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; d.appendChild(s); }
  box.appendChild(d); setTimeout(() => { if (d.parentNode) d.remove(); }, 1700);
}
function toast(t) { const e = $('toast'); e.textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => { e.textContent = ''; }, 1500); }

// ------------------------------------------------------------------ movement / physics (simulated actors)
const tmpP = new V3();
function moveActor(a, dt) {
  const i = a.input, sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
  let wx = sy * i.mz - cy * i.mx, wz = cy * i.mz + sy * i.mx;
  const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
  const spd = a.kind === 'bot' ? DIFF[S.diff].speed : 8.2;
  const acc = (a.onGround ? 70 : 24) * dt;
  a.vel.x += clamp(wx * spd - a.vel.x, -acc, acc); a.vel.z += clamp(wz * spd - a.vel.z, -acc, acc);

  a.airT = a.onGround ? 0 : a.airT + dt;
  if (i.jump && a.onGround) { a.vel.y = 10.2; a.onGround = false; a.airT = 0; if (a === me) sound.play('jump', 0.7); }
  a.vel.y = Math.max(-48, a.vel.y - 28 * dt);
  a.thrusting = false;
  if (i.jet && !a.onGround && a.airT > 0.12 && a.fuel > 0) {
    a.vel.y = Math.min(a.vel.y + 62 * dt, 9.5); a.fuel = Math.max(0, a.fuel - 34 * dt); a.thrusting = true; a.fuelDelay = 0.7;
  }
  if (!a.thrusting) { a.fuelDelay -= dt; if (a.fuelDelay <= 0) a.fuel = Math.min(100, a.fuel + (a.onGround ? 26 : 7) * dt); }

  const ox = a.pos.x, oy = a.pos.y, oz = a.pos.z;
  tmpP.set(ox + a.vel.x * dt, oy, oz + a.vel.z * dt);
  map.pushOut(tmpP, 0.45);
  const nx = tmpP.x, nz = tmpP.z;
  if (Math.abs(nx - (ox + a.vel.x * dt)) > 1e-4) a.vel.x *= 0.3;
  if (Math.abs(nz - (oz + a.vel.z * dt)) > 1e-4) a.vel.z *= 0.3;
  let ny = oy + a.vel.y * dt;
  const h = map.heightAt(nx, nz, oy, 0.7);
  if (a.vel.y <= 0 && h > -Infinity && ny <= h + 1e-4) {
    if (!a.onGround && a.vel.y < -9 && a === me) sound.play('land', 0.8);
    ny = h; a.vel.y = 0; a.onGround = true;
  } else if (a.onGround && a.vel.y <= 0 && h > -Infinity && oy - h <= 0.35) { ny = h; a.vel.y = 0; }
  else a.onGround = false;
  const ceil = map.ceiling || 70;
  if (ny > ceil) { ny = ceil; a.vel.y = Math.min(a.vel.y, 0); }
  a.pos.set(nx, ny, nz);
  if (ny < map.fallY && a.alive) {
    const recent = a.lastAttacker && S.t - a.lastHurtT < 6 ? byId.get(a.lastAttacker) : null;
    a.invuln = 0; applyDamage(a, 9999, recent, { w: 'fall' });
  }
  a.speed = Math.hypot(a.vel.x, a.vel.z);
  if (a === me && a.onGround && a.speed > 3) { a.stepT = (a.stepT || 0) - dt; if (a.stepT <= 0) { a.stepT = 0.33; sound.play('step', 0.7); } }
  a.moveF = (a.vel.x * sy + a.vel.z * cy) / 8; a.moveR = (-a.vel.x * cy + a.vel.z * sy) / 8;
}

function simActor(a, dt) {
  if (!a.alive) {
    a.respawnT -= dt;
    if (a.respawnT <= 0 && !S.over) spawnActor(a);
    return;
  }
  a.fireCd = Math.max(0, a.fireCd - dt); a.kick = Math.max(0, a.kick - dt * 6); a.invuln = Math.max(0, a.invuln - dt); a.flash = Math.max(0, a.flash - dt * 4);
  if (S.t - a.lastHurtT > 5 && a.hp < 100) a.hp = Math.min(100, a.hp + 6 * dt);
  if (a.reloadT > 0) { a.reloadT -= dt; if (a.reloadT <= 0) finishReload(a); }
  if (a.throwT >= 0) {
    a.throwT += dt / 0.45;
    if (a.pending && a.throwT >= 0.4) releaseGrenade(a);
    if (a.throwT >= 1) a.throwT = -1;
  }
  moveActor(a, dt);
}

// separate overlapping fighters a little so they never stack
function separate() {
  for (let i = 0; i < actors.length; i++) for (let j = i + 1; j < actors.length; j++) {
    const p = actors[i], q = actors[j];
    if (!p.alive || !q.alive || !p.sim && !q.sim) continue;
    const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.8 && d > 1e-4 && Math.abs(q.pos.y - p.pos.y) < 1.6) {
      const k = (0.8 - d) / d * 0.5;
      if (p.sim) { p.pos.x -= dx * k; p.pos.z -= dz * k; }
      if (q.sim) { q.pos.x += dx * k; q.pos.z += dz * k; }
    }
  }
}

// ------------------------------------------------------------------ weapons
const curDef = a => WEAPONS[a.cur];
function startReload(a) {
  const d = curDef(a), w = a.wp[a.cur];
  if (a.kind === 'bot' || a.reloadT > 0 || w.mag >= d.mag || w.reserve <= 0 || a.throwT >= 0) return;
  a.reloadT = d.reload; if (a === me) sound.play('reload');
}
function finishReload(a) {
  const d = curDef(a), w = a.wp[a.cur], take = Math.min(d.mag - w.mag, w.reserve);
  w.mag += take; w.reserve -= take;
}
function switchWeapon(a, i) {
  if (!a.wp[i] || !a.wp[i].owned || i === a.cur || !a.alive) return;
  a.cur = i; a.ch.setWeapon(i); a.reloadT = 0; a.fireCd = 0.25; if (a === me) sound.play('select', 0.7);
}
const soundNames = { blaster: 'blaster', launcher: 'launch', rocket: 'rocket' };
function volAt(p) { return clamp(1 - camera.position.distanceTo(p) / 75, 0, 1); }

function fireWeapon(a, origin, dir) {
  const def = curDef(a), w = a.wp[a.cur];
  if (!a.alive || a.reloadT > 0 || a.fireCd > 0 || a.throwT >= 0) return false;
  if (a.kind !== 'bot') {
    if (w.mag <= 0) { if (w.reserve > 0) startReload(a); else if (a === me) sound.play('empty'); a.fireCd = 0.3; return false; }
    w.mag--;
  }
  a.ch.root.updateMatrixWorld(true);
  const mz = new V3(); a.ch.muzzle(a.cur).getWorldPosition(mz);
  a.fireCd = def.rate * (a.kind === 'bot' ? DIFF[S.diff].rate : 1); a.kick = 1;
  if (a === me) S.shake = Math.max(S.shake, def.kind === 'hit' ? 0.04 : 0.18);
  if (def.kind === 'hit') {
    const sp = def.spread * (a === me ? 1 + a.speed * 0.03 : 1);
    const d = new V3(dir.x + randn() * sp, dir.y + randn() * sp, dir.z + randn() * sp).normalize();
    const hit = castRay(origin, d, a.kind === 'bot' ? 38 : def.range, a);
    const end = origin.clone().addScaledVector(d, Math.min(hit.dist, def.range));
    fx.tracer(mz, end, def.color); fx.muzzle(mz, def.color);
    if (!hit.actor && hit.dist < def.range) fx.sparks(end, 0xcfeaff, 4, 3);
    sound.play('blaster', a === me ? 0.9 : volAt(mz) * 0.8);
    send({ k: 'fire', id: a.id, w: a.cur, f: [mz.x, mz.y, mz.z].map(r2), t: [end.x, end.y, end.z].map(r2) });
    if (hit.actor) {
      const dmg = def.dmg * (hit.head ? 1.6 : 1) * (a.kind === 'bot' ? DIFF[S.diff].dmg : 1);
      dealDamage(hit.actor, dmg, a, { w: def.id, head: hit.head });
    }
  } else {
    const hit = castRay(origin, dir, 140, a);
    const tp = origin.clone().addScaledVector(dir, Math.min(hit.dist, 60));
    const v = tp.sub(mz).normalize().multiplyScalar(def.speed);
    fx.muzzle(mz, 0xffb060);
    sound.play(soundNames[def.id], a === me ? 1 : volAt(mz));
    send({ k: 'fire', id: a.id, w: a.cur, f: [mz.x, mz.y, mz.z].map(r2), t: null });
    spawnProjectile(a, def.id, mz, v);
  }
  if (a === me && a.wp[a.cur].mag === 0 && a.wp[a.cur].reserve > 0) startReload(a);
  return true;
}
const r2 = v => Math.round(v * 100) / 100;

// ------------------------------------------------------------------ grenades & projectiles
const sphGeo = new THREE.IcosahedronGeometry(1, 1);
const coconutMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, flatShading: true });
const rocketGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.55, 8).rotateX(Math.PI / 2);
const rocketMat = new THREE.MeshStandardMaterial({ color: 0xc0392b, flatShading: true });
const noseGeo = new THREE.ConeGeometry(0.1, 0.22, 8).rotateX(Math.PI / 2);
const noseMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, flatShading: true });
const GRAV = { launcher: 14, rocket: 0, bomb: 24, smoke: 24 };

function projMesh(ty) {
  let m;
  if (ty === 'launcher') { m = new THREE.Mesh(sphGeo, coconutMat); m.scale.setScalar(0.2); }
  else if (ty === 'rocket') { m = new THREE.Group(); m.add(new THREE.Mesh(rocketGeo, rocketMat)); const n = new THREE.Mesh(noseGeo, noseMat); n.position.z = 0.38; m.add(n); }
  else if (ty === 'bomb') { m = createCoconutBomb(THREE); m.scale.setScalar(1.5); }
  else { m = createSmokePot(THREE); m.scale.setScalar(1.5); }
  scene.add(m); return m;
}
function spawnProjectile(owner, ty, pos, vel, opt = {}) {
  const pid = opt.pid || `${owner.id}:${++S.pid}`;
  const p = { pid, ty, owner, pos: pos.clone(), vel: vel.clone(), mesh: projMesh(ty), age: 0, remote: !!opt.remote, grav: GRAV[ty], stopped: false, landed: 0 };
  p.mesh.position.copy(p.pos); projectiles.push(p);
  if (!p.remote) send({ k: 'pj', pid, ty, p: [pos.x, pos.y, pos.z].map(r2), v: [vel.x, vel.y, vel.z].map(r2), o: owner.id });
  return p;
}
function removeProjectile(p) { scene.remove(p.mesh); const i = projectiles.indexOf(p); if (i >= 0) projectiles.splice(i, 1); }

function beginThrow(a, vel) {
  const t = a.gtype;
  if (!a.alive || a.throwT >= 0 || a.gren[t] <= 0) return false;
  a.gren[t]--; a.throwT = 0; a.pending = { ty: t, vel }; a.reloadT = 0;
  if (a === me) sound.play('throw');
  return true;
}
function releaseGrenade(a) {
  const pd = a.pending; a.pending = null; if (!pd) return;
  const dir = pd.vel.clone().normalize();
  const pos = new V3(a.pos.x, a.pos.y + 1.55 * a.ch.scale, a.pos.z).addScaledVector(dir, 0.6);
  spawnProjectile(a, pd.ty, pos, pd.vel);
}
function grenadeVel() {
  const d = fwd(camYaw, camPitch + 0.22);
  return d.multiplyScalar(21).add(new V3(me.vel.x * 0.5, 0, me.vel.z * 0.5));
}

function updateProjectiles(dt) {
  for (let k = projectiles.length - 1; k >= 0; k--) {
    const p = projectiles[k]; p.age += dt;
    if (p.age > 12) { removeProjectile(p); continue; }
    const bouncy = p.ty === 'bomb' || p.ty === 'smoke';
    if (!p.stopped) {
      const steps = Math.max(1, Math.ceil(p.vel.length() * dt / 0.3)), h = dt / steps;
      let boom = false;
      for (let s = 0; s < steps && !boom; s++) {
        p.vel.y -= p.grav * h;
        const nx = p.pos.x + p.vel.x * h, ny = p.pos.y + p.vel.y * h, nz = p.pos.z + p.vel.z * h;
        if (!bouncy && !p.remote) {
          for (const a of actors) {
            if (!a.alive || (a === p.owner && p.age < 0.25)) continue;
            const dx = nx - a.pos.x, dy = ny - (a.pos.y + 0.95 * a.ch.scale), dz = nz - a.pos.z;
            if (dx * dx + dy * dy + dz * dz < 0.8 * 0.8) { boom = true; break; }
          }
          if (boom) break;
        }
        if (pointSolid(nx, ny, nz)) {
          if (!bouncy) { if (p.remote) { p.stopped = true; } else boom = true; break; }
          // bounce, axis by axis
          let moved = false;
          if (pointSolid(p.pos.x, ny, p.pos.z)) { p.vel.y = -p.vel.y * 0.42; p.vel.x *= 0.78; p.vel.z *= 0.78; if (Math.abs(p.vel.y) < 2.2) { p.vel.y = 0; p.vel.x *= 0.9; p.vel.z *= 0.9; } p.landed += 1; } else p.pos.y = ny;
          if (pointSolid(nx, p.pos.y, p.pos.z)) p.vel.x = -p.vel.x * 0.45; else p.pos.x = nx;
          if (pointSolid(p.pos.x, p.pos.y, nz)) p.vel.z = -p.vel.z * 0.45; else p.pos.z = nz;
          moved = true; if (moved) continue;
        }
        p.pos.set(nx, ny, nz);
      }
      if (boom) { p.stopped = true; if (!p.remote) detonate(p); continue; }
    }
    p.mesh.position.copy(p.pos);
    if (p.ty === 'rocket') {
      p.mesh.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);
      if (!p.stopped) fx.puff(p.pos, 0xcccccc, 0.18, 0.5, 0.6, new V3(0, 0.3, 0), 0.5);
      if (!p.stopped && Math.random() < 0.6) fx.spawn({ pos: p.pos, s0: 0.14, s1: 0.02, life: 0.15, c0: 0xffb030, add: true });
    } else if (p.ty === 'launcher') p.mesh.rotation.x += dt * 9;
    else {
      p.mesh.rotation.x += dt * 5; p.mesh.rotation.z += dt * 3;
      if (p.ty === 'bomb') { const blink = p.age > GRENADES.bomb.fuse - 1 ? (Math.sin(p.age * 30) > 0 ? 1.6 : 1.5) : 1.5; p.mesh.scale.setScalar(blink); }
    }
    if (!p.remote) {
      if (p.ty === 'bomb' && p.age >= GRENADES.bomb.fuse) detonate(p);
      else if (p.ty === 'smoke' && (p.age >= GRENADES.smoke.fuse + 1.5 || (p.landed > 0 && p.age >= GRENADES.smoke.fuse))) detonate(p);
    }
  }
}

function detonate(p) {
  if (!projectiles.includes(p)) return;
  const pos = p.pos.clone();
  if (p.ty === 'smoke') {
    addSmoke(pos); sound.play('smoke', volAt(pos));
    send({ k: 'boom', pid: p.pid, p: [pos.x, pos.y, pos.z].map(r2), ty: 'smoke' });
  } else {
    const def = p.ty === 'bomb' ? GRENADES.bomb : WEAPONS.find(w => w.id === p.ty);
    explodeDamage(pos, def.radius, def.dmg, p.owner, p.ty);
    showBoom(pos, def.radius);
    send({ k: 'boom', pid: p.pid, p: [pos.x, pos.y, pos.z].map(r2), r: def.radius, ty: p.ty });
  }
  removeProjectile(p);
}
function showBoom(pos, r) {
  fx.explosion(pos, r);
  const d = camera.position.distanceTo(pos);
  sound.play('explode', clamp(1 - d / 90, 0, 1));
  if (d < 40) S.shake = Math.max(S.shake, clamp(1 - d / 40, 0, 1) * 0.9);
}
function explodeDamage(pos, r, dmg, owner, ty) {
  const probe = pos.clone(); probe.y += 0.3;
  for (const a of actors) {
    if (!a.alive) continue;
    const c = chestOf(a), d = c.distanceTo(pos), reach = r + 0.6;
    if (d > reach) continue;
    const f = 1 - d / reach;
    let amt = dmg * (0.3 + 0.7 * f);
    const dir = c.clone().sub(pos); const len = dir.length() || 1; dir.divideScalar(len);
    if (d > 1.5 && worldRay(probe.x, probe.y, probe.z, dir.x, dir.y, dir.z, len - 0.4) < Infinity) amt *= 0.4;
    if (a === owner) amt *= 0.5;
    const kn = dir.clone().multiplyScalar(15 * f).add(new V3(0, 7 * f, 0));
    dealDamage(a, amt, owner, { w: ty, kn });
  }
}

function addSmoke(pos) { smokes.push({ pos: pos.clone(), r: GRENADES.smoke.radius, t: 9, puff: 0 }); }
function updateSmokes(dt) {
  for (let i = smokes.length - 1; i >= 0; i--) {
    const s = smokes[i]; s.t -= dt; s.puff -= dt;
    if (s.puff <= 0) {
      s.puff = MOBILE ? 0.3 : 0.14;
      const p = new V3(s.pos.x + rnd(-1, 1) * s.r * 0.6, s.pos.y + rnd(0.2, 2.5), s.pos.z + rnd(-1, 1) * s.r * 0.6);
      fx.puff(p, 0xd8d8d8, 1.6, 3.6, 3.2, new V3(rnd(-0.3, 0.3), rnd(0.1, 0.5), rnd(-0.3, 0.3)), Math.min(0.7, s.t / 3));
    }
    if (s.t <= 0) smokes.splice(i, 1);
  }
}
function smokeBlocks(a, b) {
  for (const s of smokes) {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, l2 = abx * abx + aby * aby + abz * abz || 1;
    const t = clamp(((s.pos.x - a.x) * abx + (s.pos.y - a.y) * aby + (s.pos.z - a.z) * abz) / l2, 0, 1);
    const dx = a.x + abx * t - s.pos.x, dy = a.y + aby * t - s.pos.y, dz = a.z + abz * t - s.pos.z;
    if (dx * dx + dy * dy + dz * dz < (s.r * 0.8) ** 2) return true;
  }
  return false;
}

// ------------------------------------------------------------------ pickups
const KIND_COL = { health: 0x5fe070, fuel: 0xffc02e, ammo: 0xd9a441, grenade: 0xff8a3a, weapon: 0x59b8ff };
function crateMesh() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.86), new THREE.MeshStandardMaterial({ color: 0x2f7fd0, flatShading: true })); m.castShadow = true; g.add(m);
  for (const z of [-0.25, 0.25]) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.38, 0.1), new THREE.MeshStandardMaterial({ color: 0xffd23f, flatShading: true })));
  g.children[1].position.z = -0.25; g.children[2].position.z = 0.25;
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), new THREE.MeshBasicMaterial({ color: 0xffffff })); star.position.y = 0.36; g.add(star);
  return g;
}
function initPickups() {
  map.pickupSpots.forEach((sp, i) => {
    let m;
    if (sp.kind === 'health') m = createChayaPickup(THREE); else if (sp.kind === 'fuel') m = createFuelPickup(THREE);
    else if (sp.kind === 'ammo') m = createAmmoPickup(THREE); else if (sp.kind === 'grenade') m = createCoconutBomb(THREE); else m = crateMesh();
    m.scale.setScalar(sp.kind === 'weapon' ? 1.5 : 1.6);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: KIND_COL[sp.kind], transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    ring.position.set(sp.x, sp.y + 0.06, sp.z);
    m.position.set(sp.x, sp.y + 0.95, sp.z);
    scene.add(m); scene.add(ring);
    pickups.push({ i, kind: sp.kind, x: sp.x, y: sp.y, z: sp.z, mesh: m, ring, active: true, t: 0 });
  });
}
function setPickup(p, on) { p.active = on; p.mesh.visible = on; p.ring.visible = on; }
function collect(a, p) {
  const aiBot = a.kind === 'bot';
  switch (p.kind) {
    case 'health': if (a.hp >= 100) return false; a.hp = Math.min(100, a.hp + 45); break;
    case 'fuel': if (a.fuel >= 95) return false; a.fuel = 100; break;
    case 'ammo': if (aiBot) return false; a.wp.forEach((w, i) => { if (w.owned) w.reserve = Math.min(WEAPONS[i].reserve * 2, w.reserve + Math.ceil(WEAPONS[i].reserve / 2)); }); a.gren.bomb = Math.min(5, a.gren.bomb + 1); break;
    case 'grenade': if (aiBot || a.gren.bomb >= 5 && a.gren.smoke >= 3) return false; a.gren.bomb = Math.min(5, a.gren.bomb + 2); a.gren.smoke = Math.min(3, a.gren.smoke + 1); break;
    case 'weapon': {
      if (aiBot) return false;
      const lock = [1, 2].filter(i => !a.wp[i].owned);
      if (!lock.length) { a.wp.forEach((w, i) => { if (w.owned) w.reserve += Math.ceil(WEAPONS[i].reserve / 2); }); break; }
      const i = lock[Math.floor(Math.random() * lock.length)];
      a.wp[i] = { owned: true, mag: WEAPONS[i].mag, reserve: Math.ceil(WEAPONS[i].reserve / 2) };
      if (a === me) { toast(`${WEAPONS[i].icon} ${WEAPONS[i].name}!`); switchWeapon(a, i); }
      break;
    }
  }
  if (a === me) { const labels = { health: '☕ +Health', fuel: '⛽ Jetpack fuel full', ammo: '📦 Ammo', grenade: '🥥 Grenades', weapon: '' }; if (labels[p.kind]) toast(labels[p.kind]); sound.play('pickup'); }
  return true;
}
function updatePickups(dt) {
  for (const p of pickups) {
    if (!p.active) { p.t -= dt; if (p.t <= 0) setPickup(p, true); continue; }
    animatePickup(p.mesh, S.t, p.y + 0.95);
    for (const a of actors) {
      if (!a.alive || !a.sim) continue;
      const dx = a.pos.x - p.x, dz = a.pos.z - p.z;
      if (dx * dx + dz * dz < 1.7 * 1.7 && Math.abs(a.pos.y - p.y) < 2.2 && collect(a, p)) {
        setPickup(p, false); p.t = 15; send({ k: 'pk', i: p.i }); break;
      }
    }
  }
}

// ------------------------------------------------------------------ bots (run on the host only)
let isl = map.islands, brs = map.bridges;
function locate(p) {
  for (let i = 0; i < isl.length; i++) { const s = isl[i]; if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 <= (s.r + 0.3) ** 2 && Math.abs(p.y - s.y) < 4.5) return { i }; }
  for (let k = 0; k < brs.length; k++) {
    const b = brs[k]; if (b.ia === undefined) continue;
    const t = ((p.x - b.x0) * (b.x1 - b.x0) + (p.z - b.z0) * (b.z1 - b.z0)) / (b.L * b.L);
    if (t < -0.03 || t > 1.03) continue;
    const across = Math.abs((p.x - b.x0) * (b.z1 - b.z0) - (p.z - b.z0) * (b.x1 - b.x0)) / b.L;
    if (across < b.w / 2 + 0.8 && Math.abs(p.y - (b.y0 + (b.y1 - b.y0) * t)) < 3.5) return { b: k };
  }
  let bi = 0, bd = 1e9; isl.forEach((s, i) => { const d = Math.hypot(p.x - s.x, p.z - s.z) - s.r; if (d < bd) { bd = d; bi = i; } });
  return { i: bi };
}
let adj = [];
function buildGraph() { adj = isl.map(() => []);
brs.forEach((b, k) => { if (b.ia !== undefined && b.ia >= 0) { adj[b.ia].push({ to: b.ib, k }); adj[b.ib].push({ to: b.ia, k }); } }); }
buildGraph();
function useMap(name) {
  if (name === curMap) return;
  scene.remove(map.group);
  if (!maps[name]) maps[name] = name === 'arena' ? buildArena(THREE) : buildMap(THREE);
  map = maps[name]; curMap = name; scene.add(map.group);
  boxes = map.obstacles; circles = map.trees; isl = map.islands; brs = map.bridges; buildGraph();
}
function bfs(from, to) {
  if (from === to) return [from];
  const prev = new Map([[from, -1]]), q = [from];
  while (q.length) { const u = q.shift(); for (const e of adj[u]) if (!prev.has(e.to)) { prev.set(e.to, u); if (e.to === to) { const path = [to]; let c = to; while (prev.get(c) !== -1) { c = prev.get(c); path.unshift(c); } return path; } q.push(e.to); } }
  return null;
}
const endPt = (b, side) => (side === 0 ? new V3(b.x0, b.y0, b.z0) : new V3(b.x1, b.y1, b.z1));
function planRoute(from, to) {
  const A = locate(from), B = locate(to);
  const starts = A.i !== undefined ? [{ i: A.i, pre: [] }] : [{ i: brs[A.b].ia, pre: [endPt(brs[A.b], 0)] }, { i: brs[A.b].ib, pre: [endPt(brs[A.b], 1)] }];
  const goals = B.i !== undefined ? [{ i: B.i, post: [] }] : [{ i: brs[B.b].ia, post: [endPt(brs[B.b], 0)] }, { i: brs[B.b].ib, post: [endPt(brs[B.b], 1)] }];
  let best = null, bl = 1e9;
  for (const s of starts) for (const g of goals) { const p = bfs(s.i, g.i); if (p && p.length < bl) { bl = p.length; best = { s, g, p }; } }
  const out = [];
  if (!best) return [to.clone()];
  best.s.pre.forEach(v => out.push(v));
  for (let n = 0; n + 1 < best.p.length; n++) {
    const u = best.p[n], v = best.p[n + 1], e = adj[u].find(x => x.to === v), b = brs[e.k];
    out.push(endPt(b, b.ia === u ? 0 : 1), endPt(b, b.ia === u ? 1 : 0));
  }
  best.g.post.forEach(v => out.push(v));
  out.push(to.clone());
  return out;
}
function newAI() {
  return { thinkT: rnd(0.3), target: null, seen: false, lastSeenPos: new V3(), lastSeenT: -99, route: [], ri: 0, replanT: 0, goal: null, roamT: 0, strafeDir: 1, strafeT: 0, burst: 0, pause: 0, reactT: 0, stuckT: 0, lastPos: new V3(), unstuck: 0, gCd: rnd(9, 18), jetT: 0, shooting: false };
}
function hasLOS(a, t) {
  const e = eyeOf(a), c = chestOf(t), d = c.clone().sub(e), len = d.length(); if (len < 0.5) return true;
  d.divideScalar(len);
  return worldRay(e.x, e.y, e.z, d.x, d.y, d.z, len - 0.6) === Infinity && !smokeBlocks(e, c);
}
function perceive(b) {
  const ai = b.ai, D = DIFF[S.diff]; let best = null, bs = 1e9;
  for (const t of actors) {
    if (t === b || !t.alive) continue;
    const d = b.pos.distanceTo(t.pos); if (d > 70) continue;
    if (!hasLOS(b, t)) continue;
    const sc = d * (t.kind !== 'bot' ? 0.8 : 1); if (sc < bs) { bs = sc; best = t; }
  }
  if (best) {
    if (ai.target !== best || !ai.seen) ai.reactT = D.react;
    ai.target = best; ai.seen = true; ai.lastSeenPos.copy(best.pos); ai.lastSeenT = S.t;
  } else { ai.seen = false; if (S.t - ai.lastSeenT > 6) ai.target = null; }
}
function newRoamGoal(b) {
  const ai = b.ai; let g = null;
  if (b.hp < 50) { let bd = 1e9; for (const p of pickups) if (p.active && p.kind === 'health') { const d = Math.hypot(p.x - b.pos.x, p.z - b.pos.z); if (d < bd) { bd = d; g = new V3(p.x, p.y, p.z); } } }
  if (!g && Math.random() < 0.45) { const ok = pickups.filter(p => p.active && (p.kind === 'health' || p.kind === 'fuel')); if (ok.length) { const p = ok[Math.floor(Math.random() * ok.length)]; g = new V3(p.x, p.y, p.z); } }
  if (!g) { const s = isl[Math.floor(Math.random() * isl.length)], a = Math.random() * 6.283, d = Math.random() * s.r * 0.5; g = new V3(s.x + Math.cos(a) * d, s.y, s.z + Math.sin(a) * d); }
  ai.goal = g; ai.roamT = rnd(7, 14); ai.route = []; ai.replanT = 0; ai.ri = 0;
}
function turnToward(cur, target, maxStep) { const d = angDiff(cur, target); return cur + clamp(d, -maxStep, maxStep); }
function aiUpdate(b, dt) {
  const ai = b.ai, D = DIFF[S.diff], inpt = b.input;
  inpt.mx = 0; inpt.mz = 0; inpt.jump = false; inpt.jet = false;
  if (!b.alive || S.over) return;
  ai.thinkT -= dt; if (ai.thinkT <= 0) { ai.thinkT = 0.22; perceive(b); }
  ai.reactT = Math.max(0, ai.reactT - dt); ai.pause -= dt; ai.gCd -= dt; ai.strafeT -= dt; ai.unstuck -= dt; ai.replanT -= dt; ai.roamT -= dt; ai.jetT -= dt;
  const t = ai.target;
  const combat = !!(t && t.alive && ai.seen);
  let goal = null;
  if (combat) goal = t.pos;
  else if (t && t.alive && S.t - ai.lastSeenT < 6) goal = ai.lastSeenPos;
  else { if (!ai.goal || ai.roamT <= 0 || Math.hypot(ai.goal.x - b.pos.x, ai.goal.z - b.pos.z) < 2) newRoamGoal(b); goal = ai.goal; }

  let mvx = 0, mvz = 0, same = true;
  if (goal) {
    const la = locate(b.pos), lg = locate(goal);
    same = la.i !== undefined && la.i === lg.i;
    let tx = goal.x, tz = goal.z;
    if (!same) {
      if (ai.replanT <= 0 || !ai.route.length) { ai.route = planRoute(b.pos, goal); ai.ri = 0; ai.replanT = 2.2; }
      let wp = ai.route[ai.ri];
      if (wp && Math.hypot(wp.x - b.pos.x, wp.z - b.pos.z) < 1.8 && Math.abs(wp.y - b.pos.y) < 4.5) { ai.ri++; wp = ai.route[ai.ri]; }
      if (wp) { tx = wp.x; tz = wp.z; }
    }
    const dx = tx - b.pos.x, dz = tz - b.pos.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    if (combat && same) {
      const f = d > 19 ? 1 : d < 9 ? -1 : 0;
      if (ai.strafeT <= 0) { ai.strafeDir = Math.random() < 0.5 ? -1 : 1; ai.strafeT = rnd(0.8, 2.2); if (Math.random() < 0.3) ai.jetT = rnd(0.3, 0.9); }
      mvx = ux * f + -uz * ai.strafeDir * 0.9; mvz = uz * f + ux * ai.strafeDir * 0.9;
    } else if (d > 1.4 || !same) { mvx = ux; mvz = uz; }
    if (combat && !same) { /* chase across islands */ }
  }

  // facing
  let face = b.yaw;
  if (combat) { face = Math.atan2(t.pos.x - b.pos.x, t.pos.z - b.pos.z); const dist = Math.hypot(t.pos.x - b.pos.x, t.pos.z - b.pos.z) || 1; b.pitch = Math.atan2((t.pos.y + 1.0) - (b.pos.y + 1.5), dist); }
  else if (mvx || mvz) { face = Math.atan2(mvx, mvz); b.pitch = 0; }
  b.yaw = turnToward(b.yaw, face, (combat ? 7 : 5) * dt);

  // edge safety: never walk into the void
  const ml = Math.hypot(mvx, mvz);
  if (ml > 0.01 && b.onGround && !map.enclosed) {
    const px = b.pos.x + (mvx / ml) * 1.8, pz = b.pos.z + (mvz / ml) * 1.8;
    const h = map.heightAt(px, pz, b.pos.y + 1.0, 2.5);
    if (!(h > -Infinity && h >= b.pos.y - 3.2)) { mvx = 0; mvz = 0; }
  }
  const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
  let mz = mvx * sy + mvz * cy, mx = -mvx * cy + mvz * sy;
  const mm = Math.hypot(mx, mz); if (mm > 1) { mx /= mm; mz /= mm; }
  inpt.mx = mx; inpt.mz = mz;

  // stuck handling and jetpack
  ai.stuckT += dt;
  if (ai.stuckT > 0.7) { const moved = ai.lastPos.distanceTo(b.pos); if ((mvx || mvz) && moved < 0.5 && b.onGround) { ai.unstuck = 0.9; ai.strafeDir = -ai.strafeDir; } ai.lastPos.copy(b.pos); ai.stuckT = 0; }
  if (map.enclosed && goal) { // arena: climb with the jetpack toward higher waypoints
    const wp = !same ? ai.route[ai.ri] : goal;
    if (wp && wp.y > b.pos.y + 1.2 && b.fuel > 8) { inpt.jump = true; inpt.jet = true; }
  }
  if (ai.unstuck > 0 || ai.jetT > 0) { inpt.jump = true; inpt.jet = true; if (ai.unstuck > 0) inpt.mx += ai.strafeDir * 0.7; }
  if (!b.onGround && b.vel.y < -7 && b.fuel > 6 && map.heightAt(b.pos.x, b.pos.z, b.pos.y + 0.7, 0) === -Infinity) { // falling into the void: rescue with jetpack
    let bi = 0, bd = 1e9; isl.forEach((s, i) => { const d = Math.hypot(b.pos.x - s.x, b.pos.z - s.z); if (d < bd) { bd = d; bi = i; } });
    const s = isl[bi], dx = s.x - b.pos.x, dz = s.z - b.pos.z, dd = Math.hypot(dx, dz) || 1;
    inpt.jet = true; inpt.jump = true; b.yaw = Math.atan2(dx, dz); inpt.mz = 1; inpt.mx = 0;
    if (dd < 2) inpt.mz = 0;
  }

  // shooting
  if (combat && ai.reactT <= 0) {
    const e = eyeOf(b), c = chestOf(t), to = c.clone().sub(e), dist = to.length();
    if (dist < 34 && Math.abs(angDiff(b.yaw, Math.atan2(to.x, to.z))) < 0.4) {
      const human = t.kind !== 'bot';
      if (ai.burst <= 0 && ai.pause <= 0) {
        const shooters = actors.filter(o => o !== b && o.kind === 'bot' && o.alive && o.ai && o.ai.shooting && o.ai.target === t).length;
        if (!human || shooters < 2) { ai.burst = 3 + Math.floor(Math.random() * 5); ai.shooting = true; }
      }
      if (ai.burst > 0 && b.fireCd <= 0) {
        to.divideScalar(dist);
        const sg = D.sigma + dist * 0.0012 + t.speed * 0.004;
        const dir = new V3(to.x + randn() * sg, to.y + randn() * sg, to.z + randn() * sg).normalize();
        if (fireWeapon(b, e, dir)) { ai.burst--; if (ai.burst <= 0) { ai.pause = rnd(0.5, 1.5) * D.rate; ai.shooting = false; } }
      }
      if (ai.gCd <= 0 && dist > 10 && dist < 26 && same && b.throwT < 0) {
        const h = Math.hypot(to.x, to.z) * dist, th = 0.7, g = 24, dy = c.y - e.y;
        const den = 2 * Math.cos(th) ** 2 * (h * Math.tan(th) - dy);
        if (den > 0) {
          const v = clamp(Math.sqrt(g * h * h / den), 8, 28), ux = to.x / (Math.hypot(to.x, to.z) || 1), uz = to.z / (Math.hypot(to.x, to.z) || 1);
          if (beginThrow(b, new V3(ux * v * Math.cos(th), v * Math.sin(th), uz * v * Math.cos(th)))) ai.gCd = rnd(11, 20);
        } else ai.gCd = 3;
      }
    } else ai.shooting = false;
  } else ai.shooting = false;
}

// ------------------------------------------------------------------ remote actors (interpolated from network state)
function packState(a) {
  const d = WEAPONS[a.cur];
  return [a.id, r2(a.pos.x), r2(a.pos.y), r2(a.pos.z), r2(a.yaw), r2(a.pitch), r2(a.vel.x), r2(a.vel.y), r2(a.vel.z),
    (a.onGround ? 1 : 0) | (a.thrusting ? 2 : 0) | (a.invuln > 0 ? 4 : 0), a.cur, Math.round(a.hp), a.alive ? 1 : 0,
    a.reloadT > 0 ? r2(1 - a.reloadT / d.reload) : -1, a.throwT >= 0 ? r2(a.throwT) : -1, Math.round(a.fuel)];
}
function applyState(s) {
  const a = byId.get(s[0]); if (!a || a.sim) return;
  const wasAlive = a.alive;
  a.tpos.set(s[1], s[2], s[3]); a.tyaw = s[4]; a.pitch = s[5]; a.vel.set(s[6], s[7], s[8]);
  const f = s[9]; a.onGround = !!(f & 1); a.thrusting = !!(f & 2); a.invuln = f & 4 ? 1 : 0;
  if (a.cur !== s[10]) { a.cur = s[10]; a.ch.setWeapon(a.cur); }
  a.hp = s[11]; a.rp = s[13]; a.tp = s[14]; a.fuel = s[15];
  const alive = !!s[12];
  if (alive && (!wasAlive || !a.seen)) { a.pos.copy(a.tpos); a.yaw = a.tyaw; a.vyaw = a.tyaw; a.spawned = true; a.ch.root.visible = true; a.ch.body.rotation.set(0, 0, 0); a.ch.deadT = 0; a.alive = true; }
  else if (!alive && wasAlive) { a.alive = false; }
  a.seen = true;
}
function stepRemote(a, dt) {
  if (!a.seen) return;
  if (a.alive) {
    const k = 1 - Math.exp(-dt * 16);
    if (a.pos.distanceTo(a.tpos) > 9) a.pos.copy(a.tpos); else a.pos.lerp(a.tpos, k);
    a.yaw += angDiff(a.yaw, a.tyaw) * k;
    a.speed = Math.hypot(a.vel.x, a.vel.z);
    const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
    a.moveF = (a.vel.x * sy + a.vel.z * cy) / 8; a.moveR = (-a.vel.x * cy + a.vel.z * sy) / 8;
    a.kick = Math.max(0, a.kick - dt * 6); a.flash = Math.max(0, a.flash - dt * 4);
  }
}

// ------------------------------------------------------------------ visuals per actor
function drawActor(a, dt) {
  const ch = a.ch;
  if (!a.spawned) return;
  ch.root.position.copy(a.pos);
  a.vyaw += angDiff(a.vyaw, a.yaw) * Math.min(1, dt * 14);
  ch.root.rotation.y = a.vyaw;
  const rp = a.sim ? (a.reloadT > 0 ? 1 - a.reloadT / WEAPONS[a.cur].reload : -1) : a.rp;
  const tp = a.sim ? a.throwT : a.tp;
  animateCharacter(ch, { speed: a.speed, onGround: a.onGround, thrusting: a.thrusting && a.alive, pitch: a.pitch, kick: a.kick, reloadP: rp ?? -1, throwP: tp ?? -1, moveFwd: a.moveF, moveRight: a.moveR, dead: !a.alive, vy: a.vel.y }, dt);
  ch.setFlash(a.flash);
  ch.root.visible = a === me ? (camDist > 1.0 || !a.alive) : true;
  if (a.thrusting && a.alive && Math.random() < 0.7) { const jp = new V3(); ch.jetPoint.getWorldPosition(jp); fx.jetSmoke(jp); }
}

// ------------------------------------------------------------------ camera
function camRay(o, d, max) { // camera collision: walls, huts and trees only (the ground is handled separately)
  for (let t = 0.3; t <= max; t += 0.35) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    for (const b of boxes) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && y >= b.bottom && y <= b.top) return t;
    for (const c of circles) { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < c.r * c.r && y <= c.top && y >= c.top - 14) return t; }
  }
  return Infinity;
}
function updateCamera(dt) {
  if (!me) return;
  const f = fwd(camYaw, camPitch), sy = Math.sin(camYaw), cy = Math.cos(camYaw);
  const pivot = new V3(me.pos.x - cy * 0.75, me.pos.y + 1.55, me.pos.z + sy * 0.75);
  const back = f.clone().negate();
  const want = 4.3, hit = camRay(pivot, back, want + 0.4);
  const target = clamp(Math.min(want, hit - 0.35), 1.9, want);
  camDist = target < camDist ? target : camDist + (target - camDist) * Math.min(1, dt * 6);
  camera.position.copy(pivot).addScaledVector(back, camDist);
  { const gh = map.heightAt(camera.position.x, camera.position.z, me.pos.y + 1.6, 0.7); if (gh > -Infinity && camera.position.y < gh + 0.45) camera.position.y = gh + 0.45; }
  if (S.shake > 0.001) { camera.position.x += (Math.random() - 0.5) * S.shake * 0.5; camera.position.y += (Math.random() - 0.5) * S.shake * 0.5; S.shake *= Math.pow(0.02, dt); }
  camera.lookAt(pivot.x + f.x * 30, pivot.y + f.y * 30, pivot.z + f.z * 30);
}
function menuCamera(dt) {
  S.t += 0;
  const a = S.t * 0.07;
  camera.position.set(Math.cos(a) * 96, 34 + Math.sin(S.t * 0.2) * 5, Math.sin(a) * 96);
  camera.lookAt(0, 4, 0);
}

// ------------------------------------------------------------------ input
function readInput() {
  if (!me || !me.alive || S.over || (S.paused && S.online)) { if (me) { me.input.mx = me.input.mz = 0; me.input.jump = me.input.jet = false; } return; }
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), mz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  mx += inp.joyX; mz += -inp.joyY;
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  me.input.mx = mx; me.input.mz = mz;
  me.input.jump = !!(keys.Space || inp.jump); me.input.jet = me.input.jump;
  me.yaw = camYaw; me.pitch = camPitch;
}
function playerActions(dt) {
  if (!me || !me.alive || S.over || (S.paused && S.online)) return;
  const f = fwd(camYaw, camPitch);
  if (inp.fire) {
    let dir = f;
    if (MOBILE) { // gentle aim assist on phones
      let best = null, ba = 0.07;
      for (const o of actors) { if (o === me || !o.alive) continue; const d = chestOf(o).sub(camera.position), l = d.length(); if (l > 70) continue; d.divideScalar(l); const ang = Math.acos(clamp(d.dot(f), -1, 1)); if (ang < ba && hasLOS(me, o)) { ba = ang; best = d; } }
      if (best) dir = f.clone().lerp(best, 0.6).normalize();
    }
    fireWeapon(me, camera.position, dir);
  }
}

addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  keys[e.code] = true;
  if (e.code === 'KeyM') toggleMute();
  if (S.mode !== 'play' || !me) return;
  if (e.code === 'Escape') return;
  if (e.code === 'KeyR') startReload(me);
  if (e.code === 'KeyQ') cycleWeapon(1);
  if (e.code === 'Digit1') switchWeapon(me, 0); if (e.code === 'Digit2') switchWeapon(me, 1); if (e.code === 'Digit3') switchWeapon(me, 2);
  if (e.code === 'KeyT') { me.gtype = me.gtype === 'bomb' ? 'smoke' : 'bomb'; sound.play('select', 0.6); }
  if (e.code === 'KeyG' && !e.repeat && me.alive) inp.gAim = true;
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'KeyG' && inp.gAim) { inp.gAim = false; if (S.mode === 'play' && me && me.alive && !S.over) beginThrow(me, grenadeVel()); }
});
function cycleWeapon(d) { if (!me) return; for (let k = 1; k <= WEAPONS.length; k++) { const i = (me.cur + d * k + WEAPONS.length * 4) % WEAPONS.length; if (me.wp[i].owned) { switchWeapon(me, i); return; } } }
addEventListener('wheel', e => { if (S.mode === 'play') cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: true });
addEventListener('contextmenu', e => { if (S.mode === 'play') e.preventDefault(); });
const locked = () => document.pointerLockElement === renderer.domElement;
addEventListener('mousemove', e => {
  if (S.mode !== 'play' || !locked() || S.paused) return;
  camYaw -= e.movementX * 0.0022; camPitch = clamp(camPitch - e.movementY * 0.0022, -1.0, 1.25);
});
renderer.domElement.addEventListener('mousedown', e => {
  if (S.mode !== 'play' || MOBILE) return;
  if (!locked() && !S.paused) { lockPointer(); return; }
  if (e.button === 0) inp.fire = true;
});
addEventListener('mouseup', e => { if (e.button === 0) inp.fire = false; });
function lockPointer() { try { const p = renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } }
document.addEventListener('pointerlockchange', () => {
  if (!locked() && S.mode === 'play' && !S.over && !MOBILE && !S.paused && !Q.has('nolock')) setPaused(true);
});
function setPaused(p) {
  if (S.mode !== 'play' || S.over) return;
  S.paused = p; inp.fire = false; inp.gAim = false;
  $('s-pause').classList.toggle('hidden', !p);
  $('pauseNote').textContent = S.online ? 'The match keeps running while you are paused.' : '';
  if (!p && !MOBILE) lockPointer();
}
$('btnResume').onclick = () => setPaused(false);
$('btnQuit').onclick = () => leaveMatch();
$('muteBtn').onclick = toggleMute;
$('gfxBtn').onclick = () => { const o = ['auto', 'low', 'med', 'high']; gfx = o[(o.indexOf(gfx) + 1) % o.length]; try { localStorage.setItem('pw_gfx', gfx); } catch (e) { /* ignore */ } applyGfx(); toast('Graphics: ' + gfx); };
function toggleMute() { sound.setMuted(!sound.muted); $('muteBtn').textContent = sound.muted ? '🔇' : '🔊'; }

// touch controls
function initTouch() {
  const joy = $('joy'), knob = $('joyKnob'), look = $('look');
  let jid = null, jc = null, lid = null, lx = 0, ly = 0;
  joy.addEventListener('pointerdown', e => { jid = e.pointerId; joy.setPointerCapture(jid); const r = joy.getBoundingClientRect(); jc = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; joyMove(e); });
  joy.addEventListener('pointermove', e => { if (e.pointerId === jid) joyMove(e); });
  const joyEnd = e => { if (e.pointerId === jid) { jid = null; inp.joyX = inp.joyY = 0; knob.style.transform = ''; } };
  joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
  function joyMove(e) { let dx = e.clientX - jc.x, dy = e.clientY - jc.y; const l = Math.hypot(dx, dy), R = 56; if (l > R) { dx = dx / l * R; dy = dy / l * R; } knob.style.transform = `translate(${dx}px,${dy}px)`; inp.joyX = dx / R; inp.joyY = dy / R; }
  look.addEventListener('pointerdown', e => { lid = e.pointerId; look.setPointerCapture(lid); lx = e.clientX; ly = e.clientY; });
  look.addEventListener('pointermove', e => { if (e.pointerId !== lid) return; camYaw -= (e.clientX - lx) * 0.0055; camPitch = clamp(camPitch - (e.clientY - ly) * 0.0045, -0.9, 1.1); lx = e.clientX; ly = e.clientY; });
  const lookEnd = e => { if (e.pointerId === lid) lid = null; };
  look.addEventListener('pointerup', lookEnd); look.addEventListener('pointercancel', lookEnd);
  const hold = (id, on, off) => { const el = $(id); el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); el.classList.add('down'); on(); }); const up = () => { el.classList.remove('down'); off && off(); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); };
  hold('bFire', () => { inp.fire = true; }, () => { inp.fire = false; });
  hold('bJump', () => { inp.jump = true; }, () => { inp.jump = false; });
  hold('bReload', () => me && startReload(me));
  hold('bSwitch', () => cycleWeapon(1));
  hold('bGren', () => { if (me && me.alive) beginThrow(me, grenadeVel()); });
  $('bGren').addEventListener('dblclick', () => { if (me) me.gtype = me.gtype === 'bomb' ? 'smoke' : 'bomb'; });
  hold('bPause', () => setPaused(true));
  $('gren').addEventListener('pointerdown', () => { if (me) me.gtype = me.gtype === 'bomb' ? 'smoke' : 'bomb'; });
  $('gren').style.pointerEvents = 'auto';
}
initTouch();

// ------------------------------------------------------------------ HUD
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setHTML(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).innerHTML = v; } }
function rankOf(a) { return [...actors].sort((p, q) => q.kos - p.kos || p.deaths - q.deaths).indexOf(a) + 1; }
function updateHUD() {
  if (!me) return;
  const d = WEAPONS[me.cur], w = me.wp[me.cur];
  setText('wName', d.icon + ' ' + d.name);
  setHTML('wAmmo', me.reloadT > 0 ? 'Reloading…' : `${w.mag} <small>/ ${w.reserve}</small>`);
  setHTML('wSlots', WEAPONS.map((x, i) => `<div class="slot ${me.wp[i].owned ? 'owned' : ''} ${i === me.cur ? 'cur' : ''}">${me.wp[i].owned ? x.icon : '🔒'}</div>`).join(''));
  $('hpFill').style.width = me.hp + '%'; setText('hpNum', String(Math.ceil(me.hp)));
  $('fuelFill').style.width = me.fuel + '%'; setText('fuelNum', String(Math.round(me.fuel)));
  $('gBomb').className = me.gtype === 'bomb' ? 'cur' : ''; $('gSmoke').className = me.gtype === 'smoke' ? 'cur' : '';
  setText('gBomb', `🥥 ×${me.gren.bomb}`); setText('gSmoke', `🏺 ×${me.gren.smoke}`);
  $('bGren').textContent = me.gtype === 'bomb' ? '🥥' : '🏺';
  const t = Math.max(0, Math.ceil(S.time)); setText('timer', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
  $('timer').classList.toggle('low', t <= 20);
  setText('scoreTxt', `KOs ${me.kos} · Rank ${rankOf(me)}/${actors.length}`);
  setText('netinfo', S.online ? `Room ${S.net && S.net.roomCode || ''} · ${actors.filter(a => a.kind !== 'bot').length} players` : '');
}
const mini = $('mini'), mctx = mini.getContext('2d');
const LABEL = { hub: 'Village', N: 'Tea', S: 'Paddy', E: 'Ruins', W: 'Backwater' };
function drawMini() {
  const W = mini.width, sc = W / (map.enclosed ? 104 : 150), cx = W / 2, cz = W / 2;
  mctx.clearRect(0, 0, W, W);
  const X = x => cx + x * sc, Z = z => cz + z * sc;
  if (map.enclosed) {
    mctx.fillStyle = '#6f7d56'; mctx.fillRect(X(-46), Z(-20), 92 * sc, 40 * sc);
    for (const b of map.obstacles) if (b.top >= 5 && b.bottom >= 3 && b.maxX < 46.5 && b.minZ > -20) { mctx.fillStyle = b.top > 12 ? '#e8c14a' : '#9aa7b8'; mctx.fillRect(X(b.minX), Z(b.minZ), (b.maxX - b.minX) * sc, (b.maxZ - b.minZ) * sc); }
  } else {
    for (const b of brs) { if (b.ia === undefined) continue; mctx.strokeStyle = '#b98a54'; mctx.lineWidth = 3; mctx.beginPath(); mctx.moveTo(X(b.x0), Z(b.z0)); mctx.lineTo(X(b.x1), Z(b.z1)); mctx.stroke(); }
    for (const s of isl) { mctx.fillStyle = '#4f9e3a'; mctx.strokeStyle = '#2d6a24'; mctx.lineWidth = 1.5; mctx.beginPath(); mctx.arc(X(s.x), Z(s.z), s.r * sc, 0, 6.283); mctx.fill(); mctx.stroke(); }
    mctx.fillStyle = 'rgba(255,255,255,.85)'; mctx.font = '9px sans-serif'; mctx.textAlign = 'center';
    for (const s of isl) if (LABEL[s.name]) mctx.fillText(LABEL[s.name], X(s.x), Z(s.z) + 3);
  }
  for (const p of pickups) if (p.active) { mctx.fillStyle = '#ffe14a'; mctx.fillRect(X(p.x) - 1.5, Z(p.z) - 1.5, 3, 3); }
  for (const a of actors) {
    if (!a.alive || a === me || !a.spawned) continue;
    mctx.fillStyle = a.kind === 'bot' ? '#ff5a4a' : '#59b8ff'; mctx.beginPath(); mctx.arc(X(a.pos.x), Z(a.pos.z), 3, 0, 6.283); mctx.fill();
  }
  if (me && me.alive) {
    mctx.save(); mctx.translate(X(me.pos.x), Z(me.pos.z)); mctx.rotate(Math.PI - camYaw);
    mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1; mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(4.5, 5); mctx.lineTo(-4.5, 5); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
  }
}
const tagEls = new Map(), tagVis = new Map();
function updateTags() {
  const box = $('tags');
  for (const a of actors) {
    if (a === me) continue;
    let el = tagEls.get(a.id);
    if (!el) { el = document.createElement('div'); el.className = 'tag'; el.innerHTML = '<span></span><i><b></b></i>'; el.firstChild.textContent = a.name; box.appendChild(el); tagEls.set(a.id, el); }
    let show = a.alive && a.spawned;
    let sx = 0, sy = 0;
    if (show) {
      const p = new V3(a.pos.x, a.pos.y + 2.15 * a.ch.scale, a.pos.z), d = p.distanceTo(camera.position);
      show = d < 60;
      if (show) { p.project(camera); show = p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05; sx = (p.x * 0.5 + 0.5) * innerWidth; sy = (-p.y * 0.5 + 0.5) * innerHeight; }
      if (show) {
        let v = tagVis.get(a.id);
        if (!v || S.t - v.t > 0.25) { const c = chestOf(a), o = camera.position, dv = c.clone().sub(o), l = dv.length(); dv.divideScalar(l); v = { t: S.t, ok: worldRay(o.x, o.y, o.z, dv.x, dv.y, dv.z, l - 0.5) === Infinity }; tagVis.set(a.id, v); }
        show = v.ok;
      }
    }
    el.style.display = show ? '' : 'none';
    if (show) { el.style.left = sx + 'px'; el.style.top = sy + 'px'; el.lastChild.firstChild.style.width = clamp(a.hp, 0, 100) + '%'; el.firstChild.style.color = a.kind === 'bot' ? '#ffd0c8' : '#bfe6ff'; }
  }
}
const arcLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, () => new V3())), new THREE.LineBasicMaterial({ color: 0xfff1a0 }));
arcLine.frustumCulled = false; arcLine.visible = false; scene.add(arcLine);
function updateArc() {
  arcLine.visible = inp.gAim && !!me && me.alive;
  if (!arcLine.visible) return;
  const p = new V3(me.pos.x, me.pos.y + 1.55, me.pos.z), v = grenadeVel(), pts = [];
  p.addScaledVector(v.clone().normalize(), 0.6);
  for (let i = 0; i < 40; i++) {
    pts.push(p.clone());
    for (let s = 0; s < 2; s++) { v.y -= 24 / 30 * 0.5; const n = p.clone().addScaledVector(v, 1 / 60); if (pointSolid(n.x, n.y, n.z)) { v.set(0, 0, 0); } else p.copy(n); }
  }
  arcLine.geometry.setFromPoints(pts);
}

// ------------------------------------------------------------------ networking
function sendState(dt) {
  if (!S.online) return;
  S.sendT -= dt; if (S.sendT > 0) return; S.sendT = 0.05;
  const list = [packState(me)];
  if (S.isHost) for (const a of actors) if (a.kind === 'bot') list.push(packState(a));
  send({ k: 'st', a: list });
}
function netMsg(from, d) {
  if (S.mode !== 'play') return;
  switch (d.k) {
    case 'st': for (const s of d.a) applyState(s); break;
    case 'fire': {
      const a = byId.get(d.id); if (!a || a.sim) break;
      a.cur = d.w; a.ch.setWeapon(d.w); a.kick = 1;
      const mz = new V3(...d.f), def = WEAPONS[d.w];
      fx.muzzle(mz, def.color);
      if (d.t) { fx.tracer(mz, new V3(...d.t), def.color); fx.sparks(new V3(...d.t), 0xcfeaff, 3, 3); }
      sound.play(soundNames[def.id], volAt(mz) * 0.8);
      break;
    }
    case 'pj': { const o = byId.get(d.o); if (o) spawnProjectile(o, d.ty, new V3(...d.p), new V3(...d.v), { remote: true, pid: d.pid }); break; }
    case 'boom': {
      const p = projectiles.find(q => q.pid === d.pid); if (p) removeProjectile(p);
      const pos = new V3(...d.p);
      if (d.ty === 'smoke') { addSmoke(pos); sound.play('smoke', volAt(pos)); } else showBoom(pos, d.r || 4);
      break;
    }
    case 'hit': { const v = byId.get(d.v); if (v && v.sim) applyDamage(v, d.d, d.a ? byId.get(d.a) : null, { w: d.w, head: !!d.h, kn: d.kn ? new V3(...d.kn) : null }); break; }
    case 'kill': handleKill(d); break;
    case 'pk': { const p = pickups[d.i]; if (p && p.active) { setPickup(p, false); p.t = 15; } break; }
    case 'clk': if (!S.isHost) S.time = d.t; break;
    case 'end': if (!S.over) { for (const s of d.s) { const a = byId.get(s[0]); if (a) { a.kos = s[1]; a.deaths = s[2]; } } endMatch(); } break;
  }
}
function netLeft(id) {
  const a = byId.get(id); if (!a) return;
  a.ch.root.visible = false; scene.remove(a.ch.root); actors = actors.filter(x => x !== a); byId.delete(id);
  const el = tagEls.get(id); if (el) { el.remove(); tagEls.delete(id); }
  toast(`${a.name} left the match`);
}

// ------------------------------------------------------------------ match flow
function clearMatch() {
  for (const a of actors) scene.remove(a.ch.root);
  for (const p of projectiles) scene.remove(p.mesh);
  for (const p of pickups) { scene.remove(p.mesh); scene.remove(p.ring); }
  actors = []; projectiles = []; smokes = []; pickups = []; byId.clear(); me = null;
  $('tags').innerHTML = ''; tagEls.clear(); tagVis.clear(); $('feed').innerHTML = ''; $('msg').innerHTML = '';
  sound.jet(0);
}
function startMatch(cfg) {
  clearMatch();
  useMap(cfg.settings.map === 'arena' ? 'arena' : 'island');
  S.online = cfg.online; S.net = cfg.net; if (S.net) S.net.roomCode = UI.room && UI.room.code;
  S.myId = cfg.myId; S.hostId = cfg.hostId; S.isHost = cfg.myId === cfg.hostId; S.settings = cfg.settings; S.diff = cfg.settings.diff;
  S.time = cfg.settings.time; S.over = false; S.paused = false; S.seed = cfg.seed; S.mode = 'play'; S.sendT = 0; S.clkT = 0; S.shake = 0;
  for (const p of cfg.players) { const isMe = p.id === cfg.myId; const a = makeActor(p.id, p.name, p.look, isMe ? 'me' : 'remote', isMe); if (isMe) me = a; }
  for (const b of makeBots(cfg.seed, cfg.settings.bots)) { const a = makeActor(b.id, b.name, b.look, 'bot', S.isHost); if (S.isHost) a.ai = newAI(); }
  initPickups();
  actors.forEach((a, i) => { if (a.sim) { spawnActor(a, i * 3 + 1); a.invuln = 4; } });
  document.body.classList.add('playing');
  $('hud').classList.remove('hidden'); $('muteBtn').classList.remove('hidden'); $('s-pause').classList.add('hidden');
  if (MOBILE) $('touch').classList.remove('hidden');
  hudCache.wSlots = null;
  sound.init(); sound.startMusic(); $('muteBtn').textContent = sound.muted ? '🔇' : '🔊';
  popup('GO!', 'പൊളിക്കൂ! · ' + (S.online ? 'online match' : 'solo match'));
  if (!MOBILE && !Q.has('nolock')) lockPointer();
  if (MOBILE) { try { const el = document.documentElement; if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {}); } catch (e) { /* ignore */ } }
}
function endMatch() {
  if (S.over) return; S.over = true; inp.fire = false; inp.gAim = false;
  if (S.isHost && S.online) send({ k: 'end', s: actors.map(a => [a.id, a.kos, a.deaths]) });
  if (document.pointerLockElement) document.exitPointerLock();
  const sorted = [...actors].sort((p, q) => q.kos - p.kos || p.deaths - q.deaths);
  const win = sorted[0] === me && me.kos > 0;
  try { const best = Number(localStorage.getItem('pw_best') || 0); if (me.kos > best) localStorage.setItem('pw_best', String(me.kos)); } catch (e) { /* ignore */ }
  sound.play(win ? 'win' : 'ko');
  setTimeout(() => {
    if (S.mode !== 'play') return;
    $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('s-pause').classList.add('hidden'); document.body.classList.remove('playing');
    UI.showResults({
      online: S.online, win, sub: win ? 'Adipoli! You topped the scoreboard.' : `Winner: ${sorted[0].name} with ${sorted[0].kos} KOs`,
      rows: sorted.map(a => ({ name: a.name + (a.kind === 'bot' ? ' 🤖' : ''), kos: a.kos, deaths: a.deaths, you: a === me })),
    });
  }, 1400);
  popup(win ? 'YOU WIN!' : 'TIME UP!', '');
}
function endMatchSilently() { S.mode = 'menu'; useMap('island'); S.over = true; clearMatch(); $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('s-pause').classList.add('hidden'); document.body.classList.remove('playing'); if (document.pointerLockElement) document.exitPointerLock(); sound.stopMusic(); }
function leaveMatch() {
  const online = S.online;
  endMatchSilently();
  if (online && UI.net.connected) { UI.net.send({ t: 'leave' }); UI.net.close(); }
  UI.setInMatch(false); UI.show('s-main'); UI.refreshMain();
}

// ------------------------------------------------------------------ main step
function step(dt) {
  S.t += dt;
  if (S.over) { fx.update(dt); updateProjectiles(dt); updateSmokes(dt); for (const a of actors) { if (a.sim) simActorOver(a, dt); drawActor(a, dt); } updateCamera(dt); return; }
  if (S.paused && !S.online) return;
  S.time -= dt;
  readInput(); playerActions(dt);
  if (me) { if (inp.gAim && me.throwT < 0) { /* aiming */ } }
  for (const a of actors) {
    if (a.sim) { if (a.ai) aiUpdate(a, dt); simActor(a, dt); } else stepRemote(a, dt);
  }
  separate();
  updateProjectiles(dt); updateSmokes(dt); updatePickups(dt); fx.update(dt);
  for (const a of actors) drawActor(a, dt);
  updateCamera(dt);
  sound.jet(me && me.alive && me.thrusting ? 1 : 0);
  sendState(dt);
  if (S.isHost) {
    S.clkT -= dt; if (S.clkT <= 0) { S.clkT = 1; send({ k: 'clk', t: Math.round(S.time) }); }
    if (S.time <= 0) { S.time = 0; endMatch(); }
  } else if (S.time < -4) endMatch();
}
function simActorOver(a, dt) { a.fireCd = Math.max(0, a.fireCd - dt); a.kick = Math.max(0, a.kick - dt * 6); if (a.alive) { a.input.mx = a.input.mz = 0; a.input.jump = a.input.jet = false; moveActor(a, dt); } }

let last = performance.now(), hudT = 0, miniT = 0, tagT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (S.mode === 'play') {
    step(dt);
    hudT -= dt; if (hudT <= 0) { hudT = 0.05; updateHUD(); }
    miniT -= dt; if (miniT <= 0) { miniT = 0.1; drawMini(); }
    tagT -= dt; if (tagT <= 0) { tagT = 0.03; updateTags(); }
    updateArc();
  } else { S.t += dt; menuCamera(dt); fx.update(dt); }
  adaptRes(dt);
  sky.update(S.t, camera);
  if (!NORENDER) renderer.render(scene, camera);
}

// ------------------------------------------------------------------ boot
const UI = initUI({
  sound, startMatch, netMsg, netLeft, endMatchSilently,
  onScreen(id) { if (id === 's-main' && S.mode === 'play') endMatchSilently(); if (id && document.pointerLockElement) document.exitPointerLock(); if (id && id !== 's-pause' && S.mode !== 'play') $('muteBtn').classList.remove('hidden'); },
});
$('muteBtn').classList.remove('hidden'); $('gfxBtn').classList.remove('hidden'); $('muteBtn').textContent = sound.muted ? '🔇' : '🔊';
applyGfx();
requestAnimationFrame(frame);

window.__g = {
  S, THREE, fx, sound, UI, startMatch, step, byId, inp, keys, castRay, worldRay, pointSolid, locate, planRoute, aiUpdate, collect, pickups, projectiles, smokes,
  fireWeapon, beginThrow, dealDamage, applyDamage, spawnActor, switchWeapon, endMatch, leaveMatch, camera,
  get map() { return map; }, get actors() { return actors; }, get me() { return me; }, set camYaw(v) { camYaw = v; }, get camYaw() { return camYaw; }, set camPitch(v) { camPitch = v; }, get camPitch() { return camPitch; },
};
