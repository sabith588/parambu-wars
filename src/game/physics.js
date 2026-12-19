import { WORLD } from './constants.js';

export function aabbOverlap3D(ax, ay, az, aw, ah, ad, bx, by, bz, bw, bh, bd) {
  return (
    Math.abs(ax - bx) < (aw + bw) * 0.5 &&
    Math.abs(ay - by) < (ah + bh) * 0.5 &&
    Math.abs(az - bz) < (ad + bd) * 0.5
  );
}

export function sphereInAabb3D(px, py, pz, radius, bx, by, bz, bw, bh, bd) {
  const cx = Math.max(bx - bw * 0.5, Math.min(px, bx + bw * 0.5));
  const cy = Math.max(by - bh * 0.5, Math.min(py, by + bh * 0.5));
  const cz = Math.max(bz - bd * 0.5, Math.min(pz, bz + bd * 0.5));
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz <= radius * radius;
}

export function stepActorPhysics3D(actor, dt, blocks, mapCollider = null) {
  if (!actor.alive) return;

  if (mapCollider) {
    // Use map.js heightAt & pushOut for exact floating island, step & bridge collision
    actor.vy += WORLD.gravity * dt;
    if (actor.vy < WORLD.maxFallSpeed) actor.vy = WORLD.maxFallSpeed;

    actor.x += actor.vx * dt;
    actor.z += actor.vz * dt;

    const feetY = actor.y - actor.height * 0.5;
    const pos = { x: actor.x, y: feetY, z: actor.z };
    mapCollider.pushOut(pos, actor.radius);
    actor.x = pos.x;
    actor.z = pos.z;

    actor.y += actor.vy * dt;
    actor.grounded = false;

    const newFeetY = actor.y - actor.height * 0.5;
    const groundY = mapCollider.heightAt(actor.x, actor.z, feetY + 0.6, 0.75);
    if (groundY > -Infinity && newFeetY <= groundY && actor.vy <= 0) {
      actor.y = groundY + actor.height * 0.5;
      actor.vy = 0;
      actor.grounded = true;
    }

    if (actor.y < (mapCollider.fallY ?? WORLD.minY)) {
      actor.hp = 0;
      actor.alive = false;
    }
    return;
  }

  const aw = actor.radius * 2;
  const ah = actor.height;
  const ad = actor.radius * 2;

  // Gravity
  actor.vy += WORLD.gravity * dt;
  if (actor.vy < WORLD.maxFallSpeed) {
    actor.vy = WORLD.maxFallSpeed;
  }

  // Move X
  actor.x += actor.vx * dt;
  actor.x = Math.max(WORLD.minX + actor.radius, Math.min(WORLD.maxX - actor.radius, actor.x));
  for (const b of blocks) {
    if (aabbOverlap3D(actor.x, actor.y, actor.z, aw, ah, ad, b.x, b.y, b.z, b.w, b.h, b.d)) {
      const overlapLeft = actor.x + actor.radius - (b.x - b.w * 0.5);
      const overlapRight = b.x + b.w * 0.5 - (actor.x - actor.radius);
      actor.x = overlapLeft < overlapRight
        ? b.x - b.w * 0.5 - actor.radius
        : b.x + b.w * 0.5 + actor.radius;
      actor.vx = 0;
    }
  }

  // Move Z
  actor.z += actor.vz * dt;
  actor.z = Math.max(WORLD.minZ + actor.radius, Math.min(WORLD.maxZ - actor.radius, actor.z));
  for (const b of blocks) {
    if (aabbOverlap3D(actor.x, actor.y, actor.z, aw, ah, ad, b.x, b.y, b.z, b.w, b.h, b.d)) {
      const overlapFront = actor.z + actor.radius - (b.z - b.d * 0.5);
      const overlapBack = b.z + b.d * 0.5 - (actor.z - actor.radius);
      actor.z = overlapFront < overlapBack
        ? b.z - b.d * 0.5 - actor.radius
        : b.z + b.d * 0.5 + actor.radius;
      actor.vz = 0;
    }
  }

  // Move Y
  actor.y += actor.vy * dt;
  actor.grounded = false;
  if (actor.y > WORLD.maxY - ah * 0.5) {
    actor.y = WORLD.maxY - ah * 0.5;
    actor.vy = 0;
  }

  for (const b of blocks) {
    if (aabbOverlap3D(actor.x, actor.y, actor.z, aw, ah, ad, b.x, b.y, b.z, b.w, b.h, b.d)) {
      const overlapBottom = actor.y + ah * 0.5 - (b.y - b.h * 0.5);
      const overlapTop = b.y + b.h * 0.5 - (actor.y - ah * 0.5);
      if (overlapTop <= overlapBottom && actor.vy <= 0) {
        actor.y = b.y + b.h * 0.5 + ah * 0.5;
        actor.vy = 0;
        actor.grounded = true;
      } else if (overlapBottom < overlapTop && actor.vy > 0) {
        actor.y = b.y - b.h * 0.5 - ah * 0.5;
        actor.vy = 0;
      }
    }
  }

  if (actor.y < WORLD.minY) {
    actor.hp = 0;
    actor.alive = false;
  }
}
