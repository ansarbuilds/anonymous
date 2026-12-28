import * as THREE from 'three';
import type { BlendshapeMap } from '../../tracking/types';
import type { MaskInstance, MaskMeta } from './types';

export const WEB_SLINGER_META: MaskMeta = {
  id: 'web-slinger',
  name: 'Web-Slinger',
  tagline: 'Mechanical squinting white lenses · Full wrap',
  accent: '#e11d48',
  occlusionMode: 'full-head',
  defaultTransform: { scale: 1.02, offsetY: 0.006, offsetZ: 0.005 },
};

function createWebTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 1024;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Base crimson athletic fabric
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#c8142a');
  grad.addColorStop(0.55, '#b11024');
  grad.addColorStop(1, '#7f0b1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  // Subtle athletic micro-hex / dot weave
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  bCtx.fillStyle = '#888888';
  const step = 12;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const ox = (y / step) % 2 === 0 ? 0 : step / 2;
      ctx.fillRect(x + ox, y, 4, 4);
      bCtx.fillRect(x + ox, y, 4, 4);
    }
  }

  // Center of web pattern aligned to nose bridge on front UV (u=0.5, v=0.52)
  const cx = size * 0.5;
  const cy = size * 0.52;

  const drawWeb = (c: CanvasRenderingContext2D, stroke: string, width: number) => {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.lineCap = 'round';

    const spokes = 18;
    for (let i = 0; i < spokes; i++) {
      const angle = (i / spokes) * Math.PI * 2;
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(angle) * size * 0.72, cy + Math.sin(angle) * size * 0.72);
      c.stroke();
    }

    const rings = [52, 105, 165, 230, 305, 390, 480];
    for (const r of rings) {
      c.beginPath();
      for (let i = 0; i <= spokes; i++) {
        const a0 = (i / spokes) * Math.PI * 2;
        const a1 = ((i + 1) / spokes) * Math.PI * 2;
        const mid = (a0 + a1) * 0.5;
        const x0 = cx + Math.cos(a0) * r;
        const y0 = cy + Math.sin(a0) * r;
        const x1 = cx + Math.cos(a1) * r;
        const y1 = cy + Math.sin(a1) * r;
        const ctrlX = cx + Math.cos(mid) * (r * 0.88);
        const ctrlY = cy + Math.sin(mid) * (r * 0.88);
        if (i === 0) c.moveTo(x0, y0);
        c.quadraticCurveTo(ctrlX, ctrlY, x1, y1);
      }
      c.stroke();
    }
  };

  drawWeb(ctx, '#141418', 5.5);
  drawWeb(bCtx, '#ffffff', 6.5);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

function createSculptedHeadShell(): THREE.BufferGeometry {
  // Base sphere oriented so UV u=0.5 faces +Z
  const geo = new THREE.SphereGeometry(0.095, 56, 48);
  geo.rotateY(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Human cranium proportions (wider at temples, taller vertically, deeper front-to-back)
    x *= 0.86;
    y *= 1.18;
    z *= 1.04;

    // Taper lower jaw & chin cleanly
    if (y < -0.01) {
      const t = Math.min(1, (-y - 0.01) / 0.11);
      x *= 1 - t * 0.34;
      if (z > 0) {
        z += t * 0.008; // slight chin prominence
      } else {
        z *= 1 - t * 0.2;
      }
    }

    // Subtle nose bridge ridge on +Z face
    if (z > 0.04) {
      const noseX = Math.exp(-(x * x) / 0.00038);
      const noseY = Math.exp(-((y + 0.004) * (y + 0.004)) / 0.0009);
      z += noseX * noseY * 0.016;

      // Cheekbone contour
      const cheekX = Math.exp(-((Math.abs(x) - 0.042) ** 2) / 0.0005);
      const cheekY = Math.exp(-((y + 0.012) ** 2) / 0.0006);
      z += cheekX * cheekY * 0.007;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

interface MechanicalLens {
  root: THREE.Group;
  upperLid: THREE.Mesh;
  lowerLid: THREE.Mesh;
  lensGlow: THREE.Mesh;
  baseRotZ: number;
  side: -1 | 1;
}

function createMechanicalLens(side: -1 | 1): MechanicalLens {
  const root = new THREE.Group();
  const baseRotZ = side * 0.24;

  // Almond / spider-eye silhouette shape
  const outerShape = new THREE.Shape();
  outerShape.moveTo(-0.024, -0.005);
  outerShape.bezierCurveTo(-0.018, 0.019, 0.014, 0.023, 0.028, 0.012);
  outerShape.bezierCurveTo(0.025, -0.011, 0.002, -0.021, -0.024, -0.005);

  const innerShape = new THREE.Shape();
  innerShape.moveTo(-0.019, -0.003);
  innerShape.bezierCurveTo(-0.014, 0.013, 0.011, 0.016, 0.021, 0.009);
  innerShape.bezierCurveTo(0.018, -0.008, 0.001, -0.015, -0.019, -0.003);

  const frameGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0022,
    bevelSegments: 3,
  });
  frameGeo.center();

  const lensGeo = new THREE.ExtrudeGeometry(innerShape, {
    depth: 0.004,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 2,
  });
  lensGeo.center();

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x111216,
    roughness: 0.26,
    metalness: 0.65,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xdbeafe,
    emissiveIntensity: 0.24,
    roughness: 0.14,
    metalness: 0.1,
  });
  const shutterMat = new THREE.MeshStandardMaterial({
    color: 0x17181f,
    roughness: 0.35,
    metalness: 0.72,
  });

  const frameMesh = new THREE.Mesh(frameGeo, frameMat);
  const lensMesh = new THREE.Mesh(lensGeo, lensMat);
  lensMesh.position.z = 0.0035;

  // Mechanical upper & lower shutter blades that pinch inward during squint/blink
  const bladeGeo = new THREE.BoxGeometry(0.048, 0.018, 0.005);
  const upperLid = new THREE.Mesh(bladeGeo, shutterMat);
  upperLid.position.set(0, 0.018, 0.0052);
  upperLid.rotation.z = -0.14;

  const lowerLid = new THREE.Mesh(bladeGeo, shutterMat);
  lowerLid.position.set(0, -0.017, 0.0052);
  lowerLid.rotation.z = 0.1;

  root.add(frameMesh, lensMesh, upperLid, lowerLid);

  // Mirror geometry cleanly for left vs right side
  if (side === -1) {
    root.scale.x = -1;
  }
  root.position.set(side * 0.036, 0.022, 0.088);
  root.rotation.set(-0.08, side * 0.36, baseRotZ);

  return { root, upperLid, lowerLid, lensGlow: lensMesh, baseRotZ, side };
}

export function createWebSlingerMask(): MaskInstance {
  const group = new THREE.Group();
  group.name = 'mask-web-slinger';

  const { map, bumpMap } = createWebTextures();
  const shellGeo = createSculptedHeadShell();
  const shellMat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: 0.0028,
    roughness: 0.62,
    metalness: 0.08,
  });

  const shellMesh = new THREE.Mesh(shellGeo, shellMat);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  group.add(shellMesh);

  // Neck collar extension so it blends cleanly into streamer's hoodie/shirt
  const neckGeo = new THREE.CylinderGeometry(0.056, 0.068, 0.07, 32, 1, true);
  const neckMesh = new THREE.Mesh(neckGeo, shellMat);
  neckMesh.position.set(0, -0.115, -0.01);
  group.add(neckMesh);

  const rightLens = createMechanicalLens(-1);
  const leftLens = createMechanicalLens(1);
  group.add(rightLens.root, leftLens.root);

  const updateLens = (
    lens: MechanicalLens,
    squint: number,
    wide: number,
    blink: number,
    browDown: number,
    browInnerUp: number
  ) => {
    const narrow = Math.min(1, squint * 0.85 + blink * 1.05 + browDown * 0.45);
    const open = Math.min(1, wide * 0.8 + browInnerUp * 0.3);

    // Mechanical shutter blades pinch inward
    lens.upperLid.position.y = 0.018 - narrow * 0.0145 + open * 0.003;
    lens.lowerLid.position.y = -0.017 + narrow * 0.0115 - open * 0.0025;

    // Subtle aperture scale & angry/surprised angle tilt
    const scaleY = 1.0 - narrow * 0.24 + open * 0.18;
    const scaleX = 1.0 + narrow * 0.06 + open * 0.06;
    lens.root.scale.set(lens.side === -1 ? -scaleX : scaleX, scaleY, 1);

    const angryTilt = browDown * 0.24 - browInnerUp * 0.14;
    lens.root.rotation.z = lens.baseRotZ + lens.side * angryTilt;
  };

  return {
    meta: WEB_SLINGER_META,
    group,
    update(blendshapes: BlendshapeMap) {
      // +X is user's left (viewer's right when unmirrored)
      updateLens(
        leftLens,
        blendshapes.eyeSquintLeft ?? 0,
        blendshapes.eyeWideLeft ?? 0,
        blendshapes.eyeBlinkLeft ?? 0,
        blendshapes.browDownLeft ?? 0,
        blendshapes.browInnerUp ?? 0
      );
      updateLens(
        rightLens,
        blendshapes.eyeSquintRight ?? 0,
        blendshapes.eyeWideRight ?? 0,
        blendshapes.eyeBlinkRight ?? 0,
        blendshapes.browDownRight ?? 0,
        blendshapes.browInnerUp ?? 0
      );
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
