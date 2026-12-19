import { BOT_CONFIG, BOT_SPAWNS, MAP_BLOCKS, PICKUP_SPAWNS, PLAYER_CONFIG, PLAYER_SPAWN } from './constants.js';

export function createActor({ id, isBot, x, y, z, maxHp, maxFuel = PLAYER_CONFIG.maxFuel }) {
  return {
    id,
    isBot,
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: isBot ? BOT_CONFIG.radius : PLAYER_CONFIG.radius,
    height: isBot ? BOT_CONFIG.height : PLAYER_CONFIG.height,
    yaw: 0, // horizontal facing in radians (0 = -Z forward)
    pitch: 0, // vertical aim in radians
    grounded: false,
    jetpacking: false,
    hp: maxHp,
    maxHp,
    fuel: maxFuel,
    maxFuel,
    fireTimer: 0,
    invulnTimer: isBot ? 0 : 3.0,
    timeSinceHit: 0,
    weapon: 'blaster',
    ammo: { blaster: 20, water: 40, coconut: 4, rocket: 2 },
    grenades: 3,
    grenadeType: 'coconut',
    alive: true,
    respawnTimer: 0,
    aiState: {
      strafeDir: id === 'bot-1' ? 1 : -1,
      decisionTimer: 0,
    },
  };
}

export function createInitialState(botCount = 6, mode = 'ffa') {
  const player = createActor({
    id: 'player',
    isBot: false,
    x: PLAYER_SPAWN.x,
    y: PLAYER_SPAWN.y,
    z: PLAYER_SPAWN.z,
    maxHp: PLAYER_CONFIG.maxHp,
    maxFuel: PLAYER_CONFIG.maxFuel,
  });

  const count = mode === '1v1' ? Math.min(1, botCount) : botCount;
  const bots = Array.from({ length: count }, (_, idx) => {
    const spawn = BOT_SPAWNS[idx % BOT_SPAWNS.length];
    return createActor({
      id: `bot-${idx + 1}`,
      isBot: true,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      maxHp: BOT_CONFIG.maxHp,
      maxFuel: 60,
    });
  });

  return {
    time: 0,
    mode,
    scoreKO: 0,
    blocks: MAP_BLOCKS,
    player,
    bots,
    projectiles: [],
    grenades: [],
    pickups: PICKUP_SPAWNS.map((pk) => ({ ...pk, active: true, respawnTimer: 0 })),
    nextProjectileId: 1,
    events: [],
  };
}
