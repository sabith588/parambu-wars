export function computeBotInput(bot, player, dt, canAttack = true, mapCollider = null) {
  const input = {
    moveX: 0, // strafe (-1 left, +1 right)
    moveZ: 0, // forward/back (+1 forward, -1 back)
    jump: false,
    jetpack: false,
    yaw: bot.yaw,
    pitch: 0,
    shoot: false,
  };

  if (!bot.alive || !player.alive) {
    return input;
  }

  const dx = player.x - bot.x;
  const dy = player.y - bot.y;
  const dz = player.z - bot.z;
  const horizDist = Math.hypot(dx, dz);

  // Face player with slight inaccuracy
  input.yaw = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.14;
  input.pitch = Math.atan2(dy, Math.max(0.01, horizDist)) + (Math.random() - 0.5) * 0.08;

  // Approach or strafe
  if (horizDist > 10) {
    input.moveZ = 1;
  } else if (horizDist < 5) {
    input.moveZ = -0.8;
  } else {
    bot.aiState.decisionTimer -= dt;
    if (bot.aiState.decisionTimer <= 0) {
      bot.aiState.strafeDir *= -1;
      bot.aiState.decisionTimer = 1.2 + Math.random() * 1.2;
    }
    input.moveX = bot.aiState.strafeDir * 0.65;
  }

  // Void check: don't walk or jump off floating island edges
  let voidAhead = false;
  if (mapCollider) {
    const sinY = Math.sin(input.yaw);
    const cosY = Math.cos(input.yaw);
    const fwdX = -sinY * input.moveZ + cosY * input.moveX;
    const fwdZ = -cosY * input.moveZ - sinY * input.moveX;
    const probeX = bot.x + fwdX * 1.6;
    const probeZ = bot.z + fwdZ * 1.6;
    const feetY = bot.y - bot.height * 0.5;
    if (mapCollider.heightAt(probeX, probeZ, feetY + 0.8, 1.0) === -Infinity) {
      voidAhead = true;
      input.moveZ = 0;
      input.moveX = bot.aiState.strafeDir * 0.4;
    }
  }

  // Jump only if safe (no void ahead) and player is higher or bot is blocked
  const speedHoriz = Math.hypot(bot.vx, bot.vz);
  if (!voidAhead && bot.grounded && (dy > 1.8 || (horizDist > 6 && speedHoriz < 0.3))) {
    input.jump = true;
  }

  if (canAttack && horizDist < 24 && bot.fireTimer <= 0) {
    input.shoot = true;
  }

  if (canAttack && bot.grenades > 0 && horizDist > 8 && horizDist < 16 && Math.random() < 0.0006) {
    input.throwGrenade = true;
  }

  return input;
}
