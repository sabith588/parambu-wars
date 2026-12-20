// Parambu Wars: grenade and pickup models (Three.js).
// Usage: const bomb = createCoconutBomb(THREE); scene.add(bomb);

function part(THREE, group, geometry, color, x = 0, y = 0, z = 0, extra = {}) {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra })
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

export function createCoconutBomb(THREE) {
  const g = new THREE.Group();
  part(THREE, g, new THREE.SphereGeometry(0.22, 14, 12), 0x6b4423).scale.y = 1.15;
  part(THREE, g, new THREE.TorusGeometry(0.21, 0.025, 8, 24), 0xb33a2b).rotation.x = Math.PI / 2;
  part(THREE, g, new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), 0xe8d8a8, 0.03, 0.31, 0).rotation.z = -0.4;
  part(THREE, g, new THREE.SphereGeometry(0.045, 8, 8), 0xffb020, 0.065, 0.39, 0,
    { emissive: 0xff6a00, emissiveIntensity: 1.5 });
  return g;
}

export function createSmokePot(THREE) {
  const g = new THREE.Group();
  part(THREE, g, new THREE.SphereGeometry(0.22, 14, 12), 0xa84f2a).scale.y = 0.85;
  part(THREE, g, new THREE.CylinderGeometry(0.1, 0.13, 0.1, 14), 0xa84f2a, 0, 0.21, 0);
  part(THREE, g, new THREE.TorusGeometry(0.11, 0.025, 8, 20), 0x7a351b, 0, 0.26, 0).rotation.x = Math.PI / 2;
  part(THREE, g, new THREE.SphereGeometry(0.08, 10, 8), 0xbbbbbb, 0, 0.34, 0,
    { transparent: true, opacity: 0.7 });
  return g;
}

// Health: a glass of chaya
export function createChayaPickup(THREE) {
  const g = new THREE.Group();
  part(THREE, g, new THREE.CylinderGeometry(0.19, 0.14, 0.42, 16), 0xb8733d, 0, 0, 0);
  part(THREE, g, new THREE.CylinderGeometry(0.2, 0.19, 0.08, 16), 0xf3e3c3, 0, 0.25, 0);
  part(THREE, g, new THREE.CylinderGeometry(0.22, 0.22, 0.03, 20), 0xd9d9d9, 0, -0.23, 0,
    { metalness: 0.6 });
  return g;
}

// Jetpack fuel: a yellow can
export function createFuelPickup(THREE) {
  const g = new THREE.Group();
  part(THREE, g, new THREE.BoxGeometry(0.36, 0.46, 0.2), 0xf2b705);
  part(THREE, g, new THREE.TorusGeometry(0.09, 0.025, 8, 16, Math.PI), 0x333333, -0.04, 0.23, 0);
  part(THREE, g, new THREE.CylinderGeometry(0.04, 0.04, 0.1, 10), 0xc0392b, 0.12, 0.27, 0);
  part(THREE, g, new THREE.BoxGeometry(0.22, 0.05, 0.22), 0x333333).rotation.z = 0.8;
  return g;
}

// Ammo: a wooden crate with brass rounds
export function createAmmoPickup(THREE) {
  const g = new THREE.Group();
  part(THREE, g, new THREE.BoxGeometry(0.48, 0.24, 0.32), 0x8a5a2b);
  part(THREE, g, new THREE.BoxGeometry(0.5, 0.05, 0.34), 0x4d6b2f);
  for (const x of [-0.14, 0, 0.14]) {
    part(THREE, g, new THREE.CylinderGeometry(0.045, 0.045, 0.16, 10), 0xd4a017, x, 0.2, 0,
      { metalness: 0.6 });
    part(THREE, g, new THREE.ConeGeometry(0.045, 0.08, 10), 0xb87333, x, 0.32, 0,
      { metalness: 0.6 });
  }
  return g;
}

// Call every frame: makes a pickup spin and float. baseY is its resting height.
export function animatePickup(pickup, time, baseY) {
  pickup.rotation.y = time * 1.5;
  pickup.position.y = baseY + Math.sin(time * 3) * 0.1;
}
