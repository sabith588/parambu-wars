import {
  BOT_CONFIG,
  BOT_SPAWNS,
  PLAYER_CONFIG,
  PLAYER_SPAWN,
  WEAPONS,
  WORLD,
} from './constants.js';
import { createInitialState } from './state.js';
import { sphereInAabb3D, stepActorPhysics3D } from './physics.js';
import { computeBotInput } from './bots.js';

export class GameEngine {
  constructor(mapCollider = null) {
    this.mapCollider = mapCollider;
    this.state = createInitialState();
  }

  reset(botCount = 6, mode = 'ffa') {
    this.state = createInitialState(botCount, mode);
  }

  respawnPlayer() {
    const p = this.state.player;
    p.x = PLAYER_SPAWN.x;
    p.y = PLAYER_SPAWN.y;
    p.z = PLAYER_SPAWN.z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.hp = p.maxHp;
    p.fuel = p.maxFuel;
    p.invulnTimer = 3.0;
    p.timeSinceHit = 0;
    p.weapon = 'blaster';
    p.ammo = { blaster: 20, water: 40, coconut: 4, rocket: 2 };
    p.grenades = 3;
    p.grenadeType = 'coconut';
    p.alive = true;
    p.fireTimer = 0;
  }

  step(dt, playerInput) {
    const clampedDt = Math.min(dt, 0.05);
    this.state.time += clampedDt;
    this.state.events.length = 0;

    const p = this.state.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - clampedDt);
    p.timeSinceHit += clampedDt;
    if (p.alive && p.timeSinceHit >= 5.0 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + 5 * clampedDt);
    }

    this._updateActor(p, playerInput, PLAYER_CONFIG, clampedDt);

    // Only let the 2 closest alive bots attack at once
    const aliveBotsSorted = this.state.bots
      .filter((b) => b.alive)
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    const attackers = new Set(aliveBotsSorted.slice(0, 2).map((b) => b.id));

    this.state.bots.forEach((bot, idx) => {
      if (!bot.alive) {
        bot.respawnTimer -= clampedDt;
        if (bot.respawnTimer <= 0) {
          const spawns = this.mapCollider?.spawnPoints || BOT_SPAWNS;
          const spawn = spawns[idx % spawns.length];
          bot.x = spawn.x;
          bot.y = (spawn.y ?? 1.2) + 0.8;
          bot.z = spawn.z;
          bot.vx = 0;
          bot.vy = 0;
          bot.vz = 0;
          bot.hp = bot.maxHp;
          bot.fuel = bot.maxFuel;
          bot.alive = true;
        }
        return;
      }
      const botInput = computeBotInput(bot, p, clampedDt, attackers.has(bot.id), this.mapCollider);
      this._updateActor(bot, botInput, BOT_CONFIG, clampedDt);
    });

    this._updateProjectiles(clampedDt);
    this._updateGrenades(clampedDt);
    this._updatePickups(clampedDt);

    return this.state;
  }

  _updateActor(actor, input, cfg, dt) {
    if (!actor.alive) return;

    if (typeof input.yaw === 'number') actor.yaw = input.yaw;
    if (typeof input.pitch === 'number') actor.pitch = input.pitch;

    // Forward (-sin(yaw), -cos(yaw)) and Right (cos(yaw), -sin(yaw))
    const sinY = Math.sin(actor.yaw);
    const cosY = Math.cos(actor.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let wishX = rightX * (input.moveX || 0) + fwdX * (input.moveZ || 0);
    let wishZ = rightZ * (input.moveX || 0) + fwdZ * (input.moveZ || 0);
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const targetVx = wishX * cfg.moveSpeed;
    const targetVz = wishZ * cfg.moveSpeed;
    const accel = actor.grounded ? PLAYER_CONFIG.groundAccel : PLAYER_CONFIG.airAccel;

    actor.vx = this._moveToward(actor.vx, targetVx, accel * dt);
    actor.vz = this._moveToward(actor.vz, targetVz, accel * dt);

    // Jump
    if (input.jump && actor.grounded) {
      actor.vy = cfg.jumpSpeed;
      actor.grounded = false;
    }

    // Jetpack
    actor.jetpacking = false;
    if (input.jetpack && !actor.grounded && actor.fuel > 0) {
      actor.jetpacking = true;
      actor.vy = Math.min(
        PLAYER_CONFIG.jetpackMaxUpSpeed,
        actor.vy + PLAYER_CONFIG.jetpackAccel * dt
      );
      actor.fuel = Math.max(0, actor.fuel - PLAYER_CONFIG.fuelDrainPerSec * dt);
    } else if (actor.grounded) {
      actor.fuel = Math.min(
        actor.maxFuel,
        actor.fuel + PLAYER_CONFIG.fuelRegenPerSec * dt
      );
    }

    stepActorPhysics3D(actor, dt, this.state.blocks, this.mapCollider);

    if (!actor.isBot) {
      const order = ['blaster', 'water', 'coconut', 'rocket'];
      if (typeof input.selectWeapon === 'number' && order[input.selectWeapon]) {
        actor.weapon = order[input.selectWeapon];
      } else if (input.switchWeapon) {
        const idx = order.indexOf(actor.weapon);
        actor.weapon = order[(idx + 1) % order.length];
      }
      if (input.reload) {
        actor.ammo[actor.weapon] = WEAPONS[actor.weapon].maxAmmo;
      }
    }

    if (input.toggleGrenadeType && !actor.isBot) {
      actor.grenadeType = actor.grenadeType === 'coconut' ? 'smoke' : 'coconut';
    }

    if (input.throwGrenade && actor.grenades > 0) {
      actor.grenades -= 1;
      this._spawnGrenade(actor);
    }

    if (actor.fireTimer > 0) {
      actor.fireTimer -= dt;
    }
    const wCfg = actor.isBot ? cfg : WEAPONS[actor.weapon];
    if (input.shoot && actor.fireTimer <= 0) {
      if (!actor.isBot) {
        if (actor.ammo[actor.weapon] <= 0) {
          return;
        }
        actor.ammo[actor.weapon] = Math.max(0, actor.ammo[actor.weapon] - 1);
      }
      actor.fireTimer = actor.isBot ? cfg.fireCooldown : wCfg.cooldown;
      this._spawnProjectile(actor, actor.isBot ? cfg : wCfg);
    }
  }

  _moveToward(current, target, maxDelta) {
    if (Math.abs(target - current) <= maxDelta) return target;
    return current + Math.sign(target - current) * maxDelta;
  }

  _spawnProjectile(owner, cfg) {
    const cosP = Math.cos(owner.pitch);
    const dirX = -Math.sin(owner.yaw) * cosP;
    const dirY = Math.sin(owner.pitch);
    const dirZ = -Math.cos(owner.yaw) * cosP;
    const muzzleDist = 0.85;

    this.state.projectiles.push({
      id: this.state.nextProjectileId++,
      ownerId: owner.id,
      isBot: owner.isBot,
      weapon: owner.isBot ? 'bot' : owner.weapon,
      x: owner.x + dirX * muzzleDist,
      y: owner.y + 0.2 + dirY * muzzleDist,
      z: owner.z + dirZ * muzzleDist,
      vx: dirX * (cfg.speed || cfg.projectileSpeed),
      vy: dirY * (cfg.speed || cfg.projectileSpeed),
      vz: dirZ * (cfg.speed || cfg.projectileSpeed),
      damage: cfg.damage || cfg.projectileDamage,
      radius: cfg.radius || PLAYER_CONFIG.projectileRadius,
      splash: cfg.splash || 0,
      ttl: PLAYER_CONFIG.projectileTtl,
    });

    this.state.events.push({ type: 'shot', ownerId: owner.id, weapon: owner.isBot ? 'bot' : owner.weapon });
  }

  _updateProjectiles(dt) {
    const remaining = [];
    const actors = [this.state.player, ...this.state.bots];
    if (this.state.remotePlayers) {
      for (const [id, rp] of this.state.remotePlayers.entries()) {
        if (rp.alive) actors.push({ ...rp, id, isRemote: true, radius: 0.48, height: 1.6 });
      }
    }

    for (const proj of this.state.projectiles) {
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      proj.z += proj.vz * dt;
      proj.ttl -= dt;

      if (proj.ttl <= 0) continue;

      let hitBlock = false;
      for (const b of this.state.blocks) {
        if (sphereInAabb3D(proj.x, proj.y, proj.z, proj.radius, b.x, b.y, b.z, b.w, b.h, b.d)) {
          hitBlock = true;
          break;
        }
      }
      if (hitBlock) {
        if (proj.splash > 0) this._applySplashDamage(proj.x, proj.y, proj.z, proj.splash, proj.damage, proj.ownerId);
        continue;
      }

      let hitActor = false;
      for (const actor of actors) {
        if (!actor.alive || actor.id === proj.ownerId) continue;
        if (proj.isBot && actor.isBot) continue;

        const aw = actor.radius * 2;
        if (
          sphereInAabb3D(
            proj.x,
            proj.y,
            proj.z,
            proj.radius,
            actor.x,
            actor.y,
            actor.z,
            aw,
            actor.height,
            aw
          )
        ) {
          if (actor.isRemote) {
            this.state.events.push({ type: 'net_hit', targetId: actor.id, damage: proj.damage });
            this.state.events.push({ type: 'hit', targetId: actor.id });
            hitActor = true;
            break;
          }
          if (actor.invulnTimer > 0) {
            hitActor = true;
            break;
          }
          if (proj.splash > 0) {
            this._applySplashDamage(proj.x, proj.y, proj.z, proj.splash, proj.damage, proj.ownerId);
          } else {
            actor.hp = Math.max(0, actor.hp - proj.damage);
            actor.timeSinceHit = 0;
            this.state.events.push({ type: 'hit', targetId: actor.id });
            if (actor.hp <= 0) {
              actor.alive = false;
              if (actor.isBot) {
                actor.respawnTimer = BOT_CONFIG.respawnDelay;
                this.state.scoreKO += 1;
              }
              this.state.events.push({ type: 'ko', targetId: actor.id });
            }
          }
          hitActor = true;
          break;
        }
      }

      if (!hitActor) {
        remaining.push(proj);
      }
    }

    this.state.projectiles = remaining;
  }

  _spawnGrenade(owner) {
    const cosP = Math.cos(owner.pitch);
    const dirX = -Math.sin(owner.yaw) * cosP;
    const dirY = Math.sin(owner.pitch) + 0.35;
    const dirZ = -Math.cos(owner.yaw) * cosP;
    const gType = owner.isBot ? 'coconut' : owner.grenadeType;
    this.state.grenades.push({
      id: this.state.nextProjectileId++,
      ownerId: owner.id,
      grenadeType: gType,
      x: owner.x + dirX * 0.8,
      y: owner.y + 0.4,
      z: owner.z + dirZ * 0.8,
      vx: dirX * 14,
      vy: dirY * 12,
      vz: dirZ * 14,
      ttl: gType === 'smoke' ? 1.2 : 3.0,
    });
  }

  _updateGrenades(dt) {
    const remaining = [];
    for (const g of this.state.grenades) {
      g.vy += WORLD.gravity * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      if (g.y < 0.25) {
        g.y = 0.25;
        g.vy *= -0.4;
        g.vx *= 0.7;
        g.vz *= 0.7;
      }
      g.ttl -= dt;
      if (g.ttl <= 0) {
        if (g.grenadeType === 'smoke') {
          this.state.events.push({ type: 'smoke', x: g.x, y: g.y, z: g.z });
        } else {
          this._applySplashDamage(g.x, g.y, g.z, 5.5, 55, g.ownerId);
        }
      } else {
        remaining.push(g);
      }
    }
    this.state.grenades = remaining;
  }

  _applySplashDamage(x, y, z, radius, maxDamage, ownerId) {
    this.state.events.push({ type: 'explosion', x, y, z });
    const actors = [this.state.player, ...this.state.bots];
    if (this.state.remotePlayers) {
      for (const [id, rp] of this.state.remotePlayers.entries()) {
        if (rp.alive) actors.push({ ...rp, id, isRemote: true, radius: 0.48, height: 1.6 });
      }
    }
    for (const actor of actors) {
      if (!actor.alive || actor.id === ownerId || actor.invulnTimer > 0) continue;
      const dx = actor.x - x;
      const dy = actor.y - y;
      const dz = actor.z - z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist <= radius) {
        const falloff = 1 - dist / (radius + 0.5);
        const dmg = Math.round(maxDamage * falloff);
        actor.hp = Math.max(0, actor.hp - dmg);
        actor.timeSinceHit = 0;

        // Knockback impulse
        const horiz = Math.max(0.1, Math.hypot(dx, dz));
        actor.vx += (dx / horiz) * 12 * falloff;
        actor.vz += (dz / horiz) * 12 * falloff;
        actor.vy += 8 * falloff;

        this.state.events.push({ type: 'hit', targetId: actor.id });
        if (actor.hp <= 0) {
          actor.alive = false;
          if (actor.isBot) {
            actor.respawnTimer = BOT_CONFIG.respawnDelay;
            this.state.scoreKO += 1;
          }
          this.state.events.push({ type: 'ko', targetId: actor.id });
        }
      }
    }
  }

  _updatePickups(dt) {
    const p = this.state.player;
    for (const pk of this.state.pickups) {
      if (!pk.active) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) pk.active = true;
        continue;
      }
      if (!p.alive) continue;
      const dist = Math.hypot(p.x - pk.x, p.z - pk.z);
      if (dist < 1.6 && Math.abs(p.y - pk.y) < 2.2) {
        if (pk.type === 'health') p.hp = Math.min(p.maxHp, p.hp + 35);
        else if (pk.type === 'fuel') p.fuel = Math.min(p.maxFuel, p.fuel + 50);
        else if (pk.type === 'coconut') p.ammo.coconut = Math.min(WEAPONS.coconut.maxAmmo, p.ammo.coconut + 8);
        else if (pk.type === 'rocket') p.ammo.rocket = Math.min(WEAPONS.rocket.maxAmmo, p.ammo.rocket + 4);
        else if (pk.type === 'grenade') p.grenades += 2;
        pk.active = false;
        pk.respawnTimer = 15;
        this.state.events.push({ type: 'pickup', pickupType: pk.type });
      }
    }
  }
}
