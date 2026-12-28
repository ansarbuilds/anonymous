import * as THREE from 'three';
import type { BlendshapeMap } from '../../tracking/types';
import type { MaskInstance, MaskMeta } from './types';

export const TACTICAL_SKULL_META: MaskMeta = {
  id: 'tactical-skull',
  name: 'Tactical Skull',
  tagline: 'Balaclava + bone faceplate · Live jaw callouts',
  accent: '#f59e0b',
  occlusionMode: 'full-head',
  defaultTransform: { scale: 1.02, offsetY: 0.005, offsetZ: 0.006 },
};

function createBoneTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e8e2d5';
  ctx.fillRect(0, 0, size, size);

  // Subtle distressed tactical scratches & bone grain
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1 + Math.random() * 4;
    ctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(90, 82, 70, 0.08)' : 'rgba(255, 252, 245, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(42, 38, 34, 0.25)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 18; i++) {
    const sx = Math.random() * size;
    const sy = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (Math.random() - 0.5) * 48, sy + (Math.random() - 0.5) * 48);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBalaclavaMesh(mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.SphereGeometry(0.094, 44, 36);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.87;
    let y = pos.getY(i) * 1.18;
    let z = pos.getZ(i) * 1.02;
    if (y < -0.02) {
      const t = Math.min(1, (-y - 0.02) / 0.1);
      x *= 1 - t * 0.28;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

function createUpperSkullPlate(boneMat: THREE.Material, darkMat: THREE.Material): THREE.Group {
  const upper = new THREE.Group();

  // Upper cranium & cheekbone plate
  const plateGeo = new THREE.SphereGeometry(
    0.089,
    40,
    28,
    -Math.PI * 0.42,
    Math.PI * 0.84,
    Math.PI * 0.22,
    Math.PI * 0.46
  );
  // Rotate so phi=0 points +Z
  plateGeo.rotateY(Math.PI / 2);

  const pos = plateGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.92;
    let y = pos.getY(i) * 1.12;
    let z = pos.getZ(i) * 1.08 + 0.008;

    // Prominent brow ridge
    const brow = Math.exp(-((y - 0.036) ** 2) / 0.00025);
    z += brow * 0.011;

    // Sculpted zygomatic cheekbones
    const cheek =
      Math.exp(-((Math.abs(x) - 0.044) ** 2) / 0.00025) *
      Math.exp(-((y + 0.006) ** 2) / 0.0003);
    z += cheek * 0.014;

    pos.setXYZ(i, x, y, z);
  }
  plateGeo.computeVertexNormals();
  upper.add(new THREE.Mesh(plateGeo, boneMat));

  // Recessed shadowed eye sockets
  const socketGeo = new THREE.SphereGeometry(0.02, 20, 16);
  socketGeo.scale(1.15, 0.86, 0.45);
  const leftSocket = new THREE.Mesh(socketGeo, darkMat);
  leftSocket.position.set(0.031, 0.02, 0.092);
  leftSocket.rotation.y = 0.28;

  const rightSocket = new THREE.Mesh(socketGeo, darkMat);
  rightSocket.position.set(-0.031, 0.02, 0.092);
  rightSocket.rotation.y = -0.28;
  upper.add(leftSocket, rightSocket);

  // Subtle glowing tactical iris dots deep inside sockets
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.65,
  });
  const dotGeo = new THREE.SphereGeometry(0.0045, 12, 12);
  const leftDot = new THREE.Mesh(dotGeo, eyeMat);
  leftDot.position.set(0.031, 0.02, 0.098);
  const rightDot = new THREE.Mesh(dotGeo, eyeMat);
  rightDot.position.set(-0.031, 0.02, 0.098);
  upper.add(leftDot, rightDot);

  // Nasal cavity triangle
  const noseGeo = new THREE.ConeGeometry(0.011, 0.026, 3);
  const nose = new THREE.Mesh(noseGeo, darkMat);
  nose.position.set(0, -0.006, 0.101);
  nose.scale.set(1, 1, 0.4);
  upper.add(nose);

  // Upper dental arch (6 sculpted teeth)
  const toothGeo = new THREE.BoxGeometry(0.0085, 0.014, 0.007);
  for (let i = -2.5; i <= 2.5; i += 1) {
    const angle = i * 0.2;
    const tooth = new THREE.Mesh(toothGeo, boneMat);
    tooth.position.set(Math.sin(angle) * 0.036, -0.036, 0.068 + Math.cos(angle) * 0.032);
    tooth.rotation.y = angle;
    upper.add(tooth);
  }

  return upper;
}

function createArticulatedJaw(boneMat: THREE.Material): THREE.Group {
  // Pivot placed at the TMJ hinge so rotating +X opens the skull jaw naturally
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.024, 0.016);

  // Curved lower mandible bar
  const mandibleGeo = new THREE.CylinderGeometry(
    0.056,
    0.044,
    0.036,
    24,
    1,
    true,
    -Math.PI * 0.42,
    Math.PI * 0.84
  );
  const mandible = new THREE.Mesh(mandibleGeo, boneMat);
  mandible.position.set(0, -0.042, 0.028);
  mandible.scale.set(0.95, 1, 1.05);
  jawPivot.add(mandible);

  // Solid sculpted chin block
  const chinGeo = new THREE.BoxGeometry(0.044, 0.026, 0.022);
  const chin = new THREE.Mesh(chinGeo, boneMat);
  chin.position.set(0, -0.054, 0.072);
  chin.rotation.x = 0.22;
  jawPivot.add(chin);

  // Lower dental arch
  const toothGeo = new THREE.BoxGeometry(0.008, 0.012, 0.0065);
  for (let i = -2.5; i <= 2.5; i += 1) {
    const angle = i * 0.19;
    const tooth = new THREE.Mesh(toothGeo, boneMat);
    tooth.position.set(Math.sin(angle) * 0.033, -0.026, 0.05 + Math.cos(angle) * 0.031);
    tooth.rotation.y = angle;
    jawPivot.add(tooth);
  }

  return jawPivot;
}

export function createTacticalSkullMask(): MaskInstance {
  const group = new THREE.Group();
  group.name = 'mask-tactical-skull';

  const boneTex = createBoneTexture();

  const balaclavaMat = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    roughness: 0.92,
    metalness: 0.02,
  });

  const boneMat = new THREE.MeshStandardMaterial({
    map: boneTex,
    color: 0xebe5d9,
    roughness: 0.56,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const darkSocketMat = new THREE.MeshStandardMaterial({
    color: 0x07080b,
    roughness: 0.95,
  });

  const balaclava = createBalaclavaMesh(balaclavaMat);
  group.add(balaclava);

  // Tactical neck gaiter
  const neckGeo = new THREE.CylinderGeometry(0.057, 0.07, 0.075, 28, 1, true);
  const neck = new THREE.Mesh(neckGeo, balaclavaMat);
  neck.position.set(0, -0.115, -0.008);
  group.add(neck);

  const upperSkull = createUpperSkullPlate(boneMat, darkSocketMat);
  const jawPivot = createArticulatedJaw(boneMat);
  group.add(upperSkull, jawPivot);

  return {
    meta: TACTICAL_SKULL_META,
    group,
    update(blendshapes: BlendshapeMap) {
      const jawOpen = blendshapes.jawOpen ?? 0;
      const jawLeft = blendshapes.jawLeft ?? 0;
      const jawRight = blendshapes.jawRight ?? 0;
      const smile =
        ((blendshapes.mouthSmileLeft ?? 0) + (blendshapes.mouthSmileRight ?? 0)) * 0.5;
      const browDown =
        ((blendshapes.browDownLeft ?? 0) + (blendshapes.browDownRight ?? 0)) * 0.5;

      // Smoothly hinge lower mandible open during voice callouts
      jawPivot.rotation.x = jawOpen * 0.48;
      jawPivot.position.x = (jawLeft - jawRight) * 0.008;
      jawPivot.position.y = -0.024 - jawOpen * 0.006 + smile * 0.003;

      // Subtle fierce upper-plate tilt when scowling
      upperSkull.rotation.x = browDown * 0.045;
    },
    dispose() {
      boneTex.dispose();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    },
  };
}
