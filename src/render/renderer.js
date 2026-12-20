import * as THREE from 'three';
import { buildMap, setupSky } from './map.js';
import { createCartoonActorMesh, createProjectileMesh } from './entities.js';
import { animateCharacter } from './character.js';
import { Effects } from './effects.js';
import {
  animatePickup,
  createAmmoPickup,
  createChayaPickup,
  createCoconutBomb,
  createFuelPickup,
  createSmokePot,
} from './models.js';

export class GameRenderer {
  constructor(canvas, initialState) {
    this.canvas = canvas;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7fb4e6);

    const isMobile = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const aspect = window.innerWidth / window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, isMobile ? 280 : 320);

    this.renderer = new THREE.WebGLRenderer({ ...(canvas ? { canvas } : {}), antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    if (!canvas) {
      const container = document.getElementById('game');
      if (container) container.appendChild(this.renderer.domElement);
      this.canvas = this.renderer.domElement;
    }

    this._setupLights();
    this.mapData = buildMap(THREE);
    this.mapGroup = this.mapData.group;
    this.scene.add(this.mapGroup);
    this.sky = setupSky(THREE, this.scene);

    this.actorMeshes = new Map();
    this.projectileMeshes = new Map();
    this.pickupMeshes = new Map();
    this.grenadeMeshes = new Map();
    this.effects = [];
    this.fx = new Effects(THREE, this.scene, isMobile ? 120 : 220);
    this.shakeTime = 0;

    // Yellow ground ring under player
    this.playerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.82, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    this.playerRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.playerRing);
    this._camRaycaster = new THREE.Raycaster();
    this._lastTime = initialState.time || 0;

    // Grenade trajectory preview dots
    this.trajDots = [];
    const dotGeo = new THREE.SphereGeometry(0.08, 6, 6);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    for (let i = 0; i < 14; i++) {
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.visible = false;
      this.scene.add(dot);
      this.trajDots.push(dot);
    }

    this._registerActor(initialState.player, 0);

    initialState.bots.forEach((bot, i) => {
      this._registerActor(bot, i);
    });

    window.addEventListener('resize', () => this._onResize());
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xfff1d6, 0x3b6e3b, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffdfb0, 1.5);
    sun.position.set(16, 26, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -30;
    this.scene.add(sun);
  }

  _registerActor(actor, botIndex = 0) {
    const parts = createCartoonActorMesh({ isBot: actor.isBot, botIndex });
    this.scene.add(parts.root);
    this.actorMeshes.set(actor.id, parts);
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  }

  render(state) {
    const dt = Math.max(0.001, state.time - this._lastTime);
    this._lastTime = state.time;

    const actors = [state.player, ...state.bots];
    if (state.remotePlayers) {
      for (const [id, rp] of state.remotePlayers.entries()) {
        if (!this.actorMeshes.has(id)) {
          this._registerActor({ id, isBot: false }, 1);
        }
        actors.push({ ...rp, id, isBot: false, isRemote: true, hp: rp.hp ?? 100, maxHp: 100, fireTimer: 0 });
      }
    }
    for (const actor of actors) {
      const parts = this.actorMeshes.get(actor.id);
      if (!parts) continue;

      parts.root.visible = actor.alive;
      if (!actor.alive) continue;

      parts.root.position.set(actor.x, actor.y - 0.8, actor.z);
      // character.js faces +Z; yaw=0 in engine faces -Z
      parts.root.rotation.y = actor.yaw + Math.PI;

      const weaponIdx = actor.weapon === 'coconut' ? 1 : actor.weapon === 'rocket' ? 2 : 0;
      if (parts.ch.weapon !== weaponIdx) parts.ch.setWeapon(weaponIdx);

      const speedHoriz = Math.hypot(actor.vx, actor.vz);
      animateCharacter(parts.ch, {
        speed: speedHoriz,
        onGround: actor.grounded,
        thrusting: actor.jetpacking,
        pitch: actor.pitch,
        kick: actor.fireTimer > 0 ? 1 : 0,
        reloadP: -1,
        throwP: -1,
        moveFwd: speedHoriz > 0.2 ? 1 : 0,
        moveRight: 0,
        dead: !actor.alive,
        vy: actor.vy,
      }, dt);

      // Floating HP bar & username (shown for bots and remote PvP players, hidden for local player)
      parts.hpGroup.visible = actor.isBot || actor.isRemote;
      if (parts.hpGroup.visible) {
        const hpRatio = Math.max(0, actor.hp / actor.maxHp);
        parts.hpFill.scale.x = Math.max(0.001, hpRatio);
        parts.hpFill.position.x = -(1 - hpRatio) * 0.52;
        parts.hpGroup.lookAt(this.camera.position);

        const label = actor.name || (actor.isBot ? 'Bot' : 'Player');
        if (parts.nameCanvas && parts.lastLabel !== label) {
          parts.lastLabel = label;
          const ctx = parts.nameCanvas.getContext('2d');
          ctx.clearRect(0, 0, 256, 64);
          ctx.font = 'bold 28px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#000';
          ctx.fillText(label, 130, 42);
          ctx.fillStyle = actor.isRemote ? '#ffd25a' : '#ffffff';
          ctx.fillText(label, 128, 40);
          parts.nameTex.needsUpdate = true;
        }
      }
    }

    // Sync projectiles & orient bullet trails
    const activeIds = new Set();
    for (const proj of state.projectiles) {
      activeIds.add(proj.id);
      let mesh = this.projectileMeshes.get(proj.id);
      if (!mesh) {
        mesh = createProjectileMesh(proj.isBot);
        this.scene.add(mesh);
        this.projectileMeshes.set(proj.id, mesh);
      }
      mesh.position.set(proj.x, proj.y, proj.z);
      mesh.lookAt(proj.x + proj.vx, proj.y + proj.vy, proj.z + proj.vz);
    }

    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    // Sync pickups
    for (const pk of state.pickups) {
      let mesh = this.pickupMeshes.get(pk.id);
      if (!mesh) {
        if (pk.type === 'health') mesh = createChayaPickup(THREE);
        else if (pk.type === 'fuel') mesh = createFuelPickup(THREE);
        else mesh = createAmmoPickup(THREE);
        mesh.scale.setScalar(1.45);
        mesh.position.set(pk.x, pk.y, pk.z);
        this.scene.add(mesh);
        this.pickupMeshes.set(pk.id, mesh);
      }
      mesh.visible = pk.active;
      if (pk.active) animatePickup(mesh, state.time, pk.y);
    }

    // Sync grenades (spin as they fly)
    const activeGrenIds = new Set();
    for (const g of state.grenades) {
      activeGrenIds.add(g.id);
      let mesh = this.grenadeMeshes.get(g.id);
      if (!mesh) {
        mesh = g.grenadeType === 'smoke' ? createSmokePot(THREE) : createCoconutBomb(THREE);
        mesh.scale.setScalar(1.25);
        this.scene.add(mesh);
        this.grenadeMeshes.set(g.id, mesh);
      }
      mesh.position.set(g.x, g.y, g.z);
      mesh.rotation.x += dt * 6;
      mesh.rotation.z += dt * 4;
    }
    for (const [id, mesh] of this.grenadeMeshes.entries()) {
      if (!activeGrenIds.has(id)) {
        this.scene.remove(mesh);
        this.grenadeMeshes.delete(id);
      }
    }

    // Update yellow ring under player
    this.playerRing.visible = state.player.alive;
    if (state.player.alive) {
      this.playerRing.position.set(state.player.x, Math.max(0.03, state.player.y - 0.77), state.player.z);
    }

    // Muzzle flashes & hit sparks from simulation events
    for (const ev of state.events) {
      if (ev.type === 'shot') {
        const owner = actors.find((a) => a.id === ev.ownerId);
        if (owner) this.fx.muzzle(new THREE.Vector3(owner.x, owner.y + 0.25, owner.z));
      } else if (ev.type === 'hit') {
        const target = actors.find((a) => a.id === ev.targetId);
        if (target) this.fx.sparks(new THREE.Vector3(target.x, target.y + 0.2, target.z), 0xff5a4a, 8, 5);
      } else if (ev.type === 'explosion') {
        this.fx.explosion(new THREE.Vector3(ev.x, ev.y + 0.3, ev.z), 4.5);
        this.shakeTime = 0.25;
      } else if (ev.type === 'smoke') {
        this._spawnSmokeCloud(ev.x, ev.y, ev.z);
      }
    }
    if (state.player.jetpacking && Math.random() < 0.5) {
      this.fx.jetSmoke(new THREE.Vector3(state.player.x, state.player.y - 0.1, state.player.z));
    }
    this.fx.update(dt);
    this._updateEffects(dt);

    // Grenade throwing path preview
    const p = state.player;
    const showTraj = !!state.aimingGrenade && p.alive && p.grenades > 0;
    if (showTraj) {
      const cosP = Math.cos(p.pitch);
      const vx = -Math.sin(p.yaw) * cosP * 14;
      const vy = (Math.sin(p.pitch) + 0.35) * 12;
      const vz = -Math.cos(p.yaw) * cosP * 14;
      for (let i = 0; i < this.trajDots.length; i++) {
        const t = (i + 1) * 0.1;
        const dot = this.trajDots[i];
        dot.position.set(
          p.x + vx * t,
          Math.max(0.15, p.y + 0.4 + vy * t + 0.5 * -28 * t * t),
          p.z + vz * t
        );
        dot.visible = true;
      }
    } else {
      for (const dot of this.trajDots) dot.visible = false;
    }

    // Third-person camera over right shoulder, with collision pull-in & screen shake
    const camDist = 5.0;
    const camHeight = 2.1;
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    const rightX = cosY;
    const rightZ = -sinY;

    const origin = new THREE.Vector3(
      p.x + rightX * 1.1,
      p.y + 0.95,
      p.z + rightZ * 1.1
    );
    const desired = new THREE.Vector3(
      p.x + rightX * 1.25 + sinY * camDist,
      p.y + camHeight - Math.sin(p.pitch) * 2.4,
      p.z + rightZ * 1.25 + cosY * camDist
    );

    const dir = desired.clone().sub(origin);
    const maxDist = dir.length();
    dir.normalize();

    this._camRaycaster.set(origin, dir);
    this._camRaycaster.far = maxDist;
    const hits = this._camRaycaster.intersectObjects(this.mapGroup.children, true);
    let finalDist = maxDist;
    if (hits.length > 0) {
      finalDist = Math.max(1.2, hits[0].distance - 0.35);
    }

    const clampedPos = origin.clone().addScaledVector(dir, finalDist);
    this.camera.position.lerp(clampedPos, 0.25);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.camera.position.x += (Math.random() - 0.5) * 0.35;
      this.camera.position.y += (Math.random() - 0.5) * 0.35;
    }

    const lookX = p.x - sinY * 6;
    const lookY = p.y + 0.6 + Math.sin(p.pitch) * 6;
    const lookZ = p.z - cosY * 6;
    this.camera.lookAt(lookX, lookY, lookZ);

    if (this.sky && this.sky.update) {
      this.sky.update(state.time, this.camera);
    }

    this.renderer.render(this.scene, this.camera);
  }

  _spawnExplosion(x, y, z) {
    const boom = new THREE.Mesh(
      new THREE.SphereGeometry(1.6, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xff6b00, transparent: true, opacity: 0.85 })
    );
    boom.position.set(x, y + 0.3, z);
    this.scene.add(boom);
    this.effects.push({ mesh: boom, ttl: 0.3, maxTtl: 0.3, vx: 0, vy: 0, vz: 0 });
  }

  _spawnSmokeCloud(x, y, z) {
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      transparent: true,
      opacity: 0.78,
      roughness: 1,
    });
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 8), smokeMat);
      puff.position.set(
        x + (Math.random() - 0.5) * 2.5,
        y + 1.0 + Math.random() * 1.2,
        z + (Math.random() - 0.5) * 2.5
      );
      this.scene.add(puff);
      this.effects.push({ mesh: puff, ttl: 6.0, maxTtl: 6.0, vx: 0, vy: 0.15, vz: 0 });
    }
  }

  _spawnMuzzleFlash(actor) {
    const cosP = Math.cos(actor.pitch);
    const dirX = -Math.sin(actor.yaw) * cosP;
    const dirY = Math.sin(actor.pitch);
    const dirZ = -Math.cos(actor.yaw) * cosP;

    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    flash.position.set(
      actor.x + dirX * 0.9,
      actor.y + 0.2 + dirY * 0.9,
      actor.z + dirZ * 0.9
    );
    this.scene.add(flash);
    this.effects.push({ mesh: flash, ttl: 0.08, maxTtl: 0.08, vx: 0, vy: 0, vz: 0 });
  }

  _spawnHitSparks(target) {
    for (let i = 0; i < 6; i++) {
      const spark = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.12, 0.12),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xff4d4d : 0xffd166 })
      );
      spark.position.set(target.x, target.y + 0.2, target.z);
      this.scene.add(spark);
      this.effects.push({
        mesh: spark,
        ttl: 0.25,
        maxTtl: 0.25,
        vx: (Math.random() - 0.5) * 6,
        vy: Math.random() * 4 + 1,
        vz: (Math.random() - 0.5) * 6,
      });
    }
  }

  _updateEffects(dt) {
    const alive = [];
    for (const fx of this.effects) {
      fx.ttl -= dt;
      if (fx.ttl <= 0) {
        this.scene.remove(fx.mesh);
        continue;
      }
      fx.mesh.position.x += fx.vx * dt;
      fx.mesh.position.y += fx.vy * dt;
      fx.mesh.position.z += fx.vz * dt;
      fx.mesh.scale.setScalar(fx.ttl / fx.maxTtl);
      alive.push(fx);
    }
    this.effects = alive;
  }
}
