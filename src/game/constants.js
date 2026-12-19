export const WORLD = {
  minX: -105,
  maxX: 105,
  minZ: -105,
  maxZ: 105,
  minY: -10,
  maxY: 28,
  gravity: -28,
  maxFallSpeed: -22,
};

export const PLAYER_CONFIG = {
  radius: 0.48,
  height: 1.6,
  moveSpeed: 9.5,
  groundAccel: 60,
  airAccel: 30,
  jumpSpeed: 12.0,
  jetpackAccel: 42,
  jetpackMaxUpSpeed: 11.0,
  maxFuel: 100,
  fuelDrainPerSec: 34,
  fuelRegenPerSec: 26,
  maxHp: 100,
  fireCooldown: 0.2,
  projectileSpeed: 28,
  projectileDamage: 20,
  projectileTtl: 1.8,
  projectileRadius: 0.2,
};

export const BOT_CONFIG = {
  radius: 0.48,
  height: 1.6,
  moveSpeed: 5.4,
  jumpSpeed: 11.0,
  maxHp: 80,
  fireCooldown: 1.4,
  projectileSpeed: 18,
  projectileDamage: 6,
  respawnDelay: 3.5,
};

/**
 * 3x Larger Kerala Map (210x210 playable) with 4 connected areas:
 * 1. Village (center-west)
 * 2. Paddy Fields (north-east)
 * 3. Backwater with Houseboats & Wooden Bridge (south-east)
 * 4. Tea Estate Hill (south-west)
 */
export const MAP_BLOCKS = [
  // --- 7 FLOATING ISLANDS AT DIFFERENT HEIGHTS ---
  // Center Village Island (y = 0 top)
  { id: 'isl-center', x: 0, y: -2, z: 0, w: 30, h: 4, d: 30, type: 'island' },
  // North Tea Shop Island (y = 2 top)
  { id: 'isl-north', x: 0, y: 0, z: -34, w: 24, h: 4, d: 22, type: 'island' },
  // South Hut Island (y = 1.5 top)
  { id: 'isl-south', x: 0, y: -0.5, z: 34, w: 24, h: 4, d: 22, type: 'island' },
  // East High Island (y = 3.5 top)
  { id: 'isl-east', x: 34, y: 1.5, z: 0, w: 22, h: 4, d: 24, type: 'island' },
  // West Coconut Grove Island (y = 2.5 top)
  { id: 'isl-west', x: -34, y: 0.5, z: 0, w: 22, h: 4, d: 24, type: 'island' },
  // NE Lookout Island (y = 5 top)
  { id: 'isl-ne', x: 30, y: 3.0, z: -30, w: 16, h: 4, d: 16, type: 'island' },
  // SW Temple/Hut Island (y = 4 top)
  { id: 'isl-sw', x: -30, y: 2.0, z: 30, w: 16, h: 4, d: 16, type: 'island' },

  // --- WOODEN BRIDGES & STEPPED RAMPS ---
  { id: 'bridge-n', x: 0, y: 1.0, z: -19, w: 4.5, h: 0.6, d: 10, type: 'bridge' },
  { id: 'bridge-s', x: 0, y: 0.75, z: 19, w: 4.5, h: 0.6, d: 10, type: 'bridge' },
  { id: 'bridge-e', x: 19, y: 1.75, z: 0, w: 10, h: 0.6, d: 4.5, type: 'bridge' },
  { id: 'bridge-w', x: -19, y: 1.25, z: 0, w: 10, h: 0.6, d: 4.5, type: 'bridge' },
  { id: 'bridge-ne', x: 16, y: 3.5, z: -28, w: 12, h: 0.6, d: 4.0, type: 'bridge' },
  { id: 'bridge-sw', x: -16, y: 2.75, z: 28, w: 12, h: 0.6, d: 4.0, type: 'bridge' },

  // --- BUILDINGS & LATERITE-STONE COVER ---
  { id: 'teashop-1', x: -6, y: 1.6, z: -34, w: 5.2, h: 3.2, d: 4.2, type: 'teashop' },
  { id: 'hut-1', x: 7, y: 1.5, z: 34, w: 4.6, h: 3.0, d: 4.6, type: 'hut' },
  { id: 'hut-2', x: -34, y: 4.0, z: -5, w: 4.6, h: 3.0, d: 4.6, type: 'hut' },
  { id: 'hut-3', x: 34, y: 5.0, z: 6, w: 4.6, h: 3.0, d: 4.6, type: 'hut' },

  // Laterite-stone walls & blocks
  { id: 'lat-1', x: -6, y: 0.6, z: -5, w: 4.5, h: 1.2, d: 0.9, type: 'laterite' },
  { id: 'lat-2', x: 6, y: 0.6, z: 5, w: 4.5, h: 1.2, d: 0.9, type: 'laterite' },
  { id: 'lat-3', x: 5, y: 2.6, z: -30, w: 3.0, h: 1.2, d: 1.2, type: 'laterite' },
  { id: 'lat-4', x: 30, y: 4.1, z: -4, w: 1.2, h: 1.2, d: 4.0, type: 'laterite' },
  { id: 'lat-5', x: -30, y: 3.1, z: 4, w: 1.2, h: 1.2, d: 4.0, type: 'laterite' },
  { id: 'auto-1', x: 4, y: 0.9, z: -6, w: 1.6, h: 1.8, d: 2.6, type: 'auto' },
];

export const BOT_SPAWNS = [
  { x: 0, y: 3.2, z: -34 },
  { x: 0, y: 2.8, z: 34 },
  { x: 34, y: 4.8, z: 0 },
  { x: -34, y: 3.8, z: 0 },
  { x: 30, y: 6.2, z: -30 },
  { x: -30, y: 5.2, z: 30 },
];

export const PLAYER_SPAWN = { x: 0, y: 1.2, z: 6 };

export const WEAPONS = {
  blaster: {
    id: 'blaster',
    name: 'Blaster',
    damage: 20,
    cooldown: 0.22,
    speed: 28,
    maxAmmo: 20,
    radius: 0.2,
    splash: 0,
  },
  water: {
    id: 'water',
    name: 'Water Blaster',
    damage: 10,
    cooldown: 0.12,
    speed: 32,
    maxAmmo: 40,
    radius: 0.16,
    splash: 0,
  },
  coconut: {
    id: 'coconut',
    name: 'Coconut Launcher',
    damage: 45,
    cooldown: 0.65,
    speed: 22,
    maxAmmo: 8,
    radius: 0.32,
    splash: 0,
  },
  rocket: {
    id: 'rocket',
    name: 'Firecracker Rocket',
    damage: 65,
    cooldown: 0.9,
    speed: 24,
    maxAmmo: 3,
    radius: 0.26,
    splash: 4.5,
  },
};

export const PICKUP_SPAWNS = [
  { id: 'pk-hp-1', type: 'health', x: -12, y: 0.8, z: -4 },
  { id: 'pk-fuel-1', type: 'fuel', x: 5, y: 0.8, z: -12 },
  { id: 'pk-coco-1', type: 'coconut', x: 45, y: 0.8, z: -45 },
  { id: 'pk-rock-1', x: -55, y: 6.8, z: 58, type: 'rocket' },
  { id: 'pk-hp-2', type: 'health', x: 52, y: 1.2, z: 52 },
  { id: 'pk-fuel-2', type: 'fuel', x: -50, y: 2.8, z: 50 },
  { id: 'pk-gren-1', type: 'grenade', x: 0, y: 0.8, z: 0 },
];
