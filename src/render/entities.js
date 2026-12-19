import * as THREE from 'three';
import { createCharacter } from './character.js';

export function createCartoonActorMesh({ isBot, botIndex = 0 }) {
  const shirt = isBot ? (botIndex % 2 === 0 ? 0xdc2626 : 0x9333ea) : 0x2d6cdf;
  const ch = createCharacter(THREE, {
    shirt,
    mustache: !isBot || botIndex % 2 === 1,
    band: isBot ? 0xdc2626 : null,
  });

  // Floating 3D health bar (bots only)
  const hpGroup = new THREE.Group();
  hpGroup.position.set(0, 2.25, 0);
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x111111, side: THREE.DoubleSide })
  );
  hpGroup.add(hpBg);
  const hpFill = new THREE.Mesh(
    new THREE.PlaneGeometry(1.04, 0.1),
    new THREE.MeshBasicMaterial({ color: 0xff4d4d, side: THREE.DoubleSide })
  );
  hpFill.position.z = 0.01;
  hpGroup.add(hpFill);
  ch.root.add(hpGroup);

  return {
    root: ch.root,
    ch,
    hpGroup,
    hpFill,
  };
}

export function createProjectileMesh(isBot) {
  const geo = new THREE.CylinderGeometry(0.02, 0.01, 0.45, 6);
  geo.rotateX(Math.PI / 2);
  return new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: isBot ? 0xff7b54 : 0xfff07c,
    })
  );
}
