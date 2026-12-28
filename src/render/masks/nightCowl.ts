import * as THREE from 'three';
import type { BlendshapeMap } from '../../tracking/types';
import type { MaskInstance, MaskMeta } from './types';

export const NIGHT_COWL_META: MaskMeta = {
  id: 'night-cowl',
  name: 'Night Cowl',
  tagline: 'Upper armored cowl · Live brow scowl · Open mouth',
  accent: '#38bdf8',
  occlusionMode: 'upper-head',
  defaultTransform: { scale: 1.03, offsetY: 0.01, offsetZ: 0.004 },
};

function createCarbonKevlarTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bCtx = b.getContext('2d')!;

  ctx.fillStyle = '#181a20';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, size, size);

  // Diagonal carbon-kevlar weave
  const tile = 16;
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      const parity = ((x + y) / tile) % 2 === 0;
      ctx.fillStyle = parity ? '#222630' : '#14161b';
      ctx.fillRect(x, y, tile - 1, tile / 2);
      bCtx.fillStyle = parity ? '#969696' : '#4a4a4a';
      bCtx.fillRect(x, y, tile - 1, tile / 2);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);

  return { map, bumpMap };
}

/**
 * Upper-face armored cowl shell with a clean cutout below the nose/cheekbones
 * so the streamer's real mouth and jaw remain completely visible.
 */
function createUpperCowlShell(): THREE.BufferGeometry {
  // Partial sphere covering top + upper face (thetaLength ~ 0.60 * PI)
  const geo = new THREE.SphereGeometry(0.098, 56, 36, 0, Math.PI * 2, 0, Math.PI * 0.62);
  geo.rotateY(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    x *= 0.89;
    y *= 1.15;
    z *= 1.04;

    // Carve an angular vigilante mouth opening on the front (+Z) lower rim
    if (z > 0.02 && y < -0.008) {
      const centerFactor = Math.exp(-(x * x) / 0.0018);
      y += centerFactor * 0.022;
    }

    // Angular armored nose guard extending down between the eyes
    if (z > 0.055 && Math.abs(x) < 0.022 && y < 0.035 && y > -0.032) {
      const ridge = 1 - Math.abs(x) / 0.022;
      z += ridge * 0.018;
      y -= ridge * 0.016;
    }

    // Sculpted cheek armor flanges sweeping down the jaw sides
    if (Math.abs(x) > 0.048 && z > -0.02 && y < 0.0) {
      y -= 0.022 * Math.min(1, (Math.abs(x) - 0.048) / 0.03);
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createPointedEar(side: -1 | 1, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.ConeGeometry(0.018, 0.095, 5);
  geo.scale(0.55, 1, 1.15);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(side * 0.064, 0.125, -0.008);
  mesh.rotation.set(-0.14, side * 0.08, -side * 0.08);
  return mesh;
}

export function createNightCowlMask(): MaskInstance {
  const group = new THREE.Group();
  group.name = 'mask-night-cowl';

  const { map, bumpMap } = createCarbonKevlarTextures();

  const armorMat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: 0.0022,
    color: 0x222630,
    roughness: 0.42,
    metalness: 0.38,
    side: THREE.DoubleSide,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.3,
    metalness: 0.65,
  });

  const eyeSlitMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x7dd3fc,
    emissiveIntensity: 0.85,
    roughness: 0.15,
    metalness: 0.1,
  });

  const shellMesh = new THREE.Mesh(createUpperCowlShell(), armorMat);
  group.add(shellMesh);

  // Swept pointed ears
  group.add(createPointedEar(-1, armorMat), createPointedEar(1, armorMat));

  // Center forehead crest ridge
  const crestGeo = new THREE.BoxGeometry(0.012, 0.052, 0.016);
  const crest = new THREE.Mesh(crestGeo, trimMat);
  crest.position.set(0, 0.068, 0.086);
  crest.rotation.x = -0.35;
  group.add(crest);

  // Articulated armored brow plates (react to browDown & browInnerUp)
  const browGeo = new THREE.BoxGeometry(0.044, 0.015, 0.018);
  const leftBrow = new THREE.Mesh(browGeo, trimMat);
  leftBrow.position.set(0.032, 0.036, 0.094);
  leftBrow.rotation.set(0.1, 0.28, 0.16);

  const rightBrow = new THREE.Mesh(browGeo, trimMat);
  rightBrow.position.set(-0.032, 0.036, 0.094);
  rightBrow.rotation.set(0.1, -0.28, -0.16);
  group.add(leftBrow, rightBrow);

  // Tactical glowing white eye slits tucked under the brow plates
  const slitGeo = new THREE.BoxGeometry(0.026, 0.0065, 0.004);
  const leftSlit = new THREE.Mesh(slitGeo, eyeSlitMat);
  leftSlit.position.set(0.033, 0.021, 0.095);
  leftSlit.rotation.set(0, 0.28, 0.12);

  const rightSlit = new THREE.Mesh(slitGeo, eyeSlitMat);
  rightSlit.position.set(-0.033, 0.021, 0.095);
  rightSlit.rotation.set(0, -0.28, -0.12);
  group.add(leftSlit, rightSlit);

  return {
    meta: NIGHT_COWL_META,
    group,
    update(blendshapes: BlendshapeMap) {
      const browDownL = blendshapes.browDownLeft ?? 0;
      const browDownR = blendshapes.browDownRight ?? 0;
      const browUp = blendshapes.browInnerUp ?? 0;

      const squintL = blendshapes.eyeSquintLeft ?? 0;
      const squintR = blendshapes.eyeSquintRight ?? 0;
      const blinkL = blendshapes.eyeBlinkLeft ?? 0;
      const blinkR = blendshapes.eyeBlinkRight ?? 0;

      // Furrow brow plates down and inward on scowl
      leftBrow.position.y = 0.036 - browDownL * 0.0085 + browUp * 0.005;
      leftBrow.rotation.z = 0.16 + browDownL * 0.28 - browUp * 0.18;

      rightBrow.position.y = 0.036 - browDownR * 0.0085 + browUp * 0.005;
      rightBrow.rotation.z = -0.16 - browDownR * 0.28 + browUp * 0.18;

      // Eye slits compress on squint / blink
      const openL = Math.max(0.08, 1 - Math.min(1, blinkL * 0.95 + squintL * 0.55));
      const openR = Math.max(0.08, 1 - Math.min(1, blinkR * 0.95 + squintR * 0.55));
      leftSlit.scale.set(1, openL, 1);
      rightSlit.scale.set(1, openR, 1);
    },
    dispose() {
      map.dispose();
      bumpMap.dispose();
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
