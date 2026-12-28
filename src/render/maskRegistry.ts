import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BlendshapeMap } from '../tracking/types';
import {
  DEFAULT_MASK_TRANSFORM,
  type MaskInstance,
  type MaskMeta,
  type MaskTransform,
} from './masks/types';
import { createWebSlingerMask, WEB_SLINGER_META } from './masks/webSlinger';
import { createNightCowlMask, NIGHT_COWL_META } from './masks/nightCowl';
import { createTacticalSkullMask, TACTICAL_SKULL_META } from './masks/tacticalSkull';

export const NONE_MASK_META: MaskMeta = {
  id: 'none',
  name: 'Raw Camera',
  tagline: 'No 3D mask · Pass-through preview',
  accent: '#71717a',
  occlusionMode: 'none',
};

export const BUILTIN_MASK_METAS: MaskMeta[] = [
  WEB_SLINGER_META,
  NIGHT_COWL_META,
  TACTICAL_SKULL_META,
  NONE_MASK_META,
];

const PRESET_STORAGE_KEY = 'anonymous.maskTransformPresets.v1';

export function loadTransformPreset(maskId: string, meta?: MaskMeta): MaskTransform {
  try {
    const raw = localStorage.getItem(PRESET_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Partial<MaskTransform>>;
      if (parsed[maskId]) {
        return {
          ...DEFAULT_MASK_TRANSFORM,
          ...(meta?.defaultTransform ?? {}),
          ...parsed[maskId],
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    ...DEFAULT_MASK_TRANSFORM,
    ...(meta?.defaultTransform ?? {}),
  };
}

export function saveTransformPreset(maskId: string, transform: MaskTransform): void {
  try {
    const raw = localStorage.getItem(PRESET_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, MaskTransform>) : {};
    parsed[maskId] = transform;
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota errors
  }
}

export function createBuiltinMask(id: string): MaskInstance | null {
  switch (id) {
    case 'web-slinger':
      return createWebSlingerMask();
    case 'night-cowl':
      return createNightCowlMask();
    case 'tactical-skull':
      return createTacticalSkullMask();
    case 'none':
    default:
      return null;
  }
}

/**
 * Loads a user-provided .glb / .gltf file, auto-normalizes it to human head scale (~0.20 m),
 * and binds any matching ARKit morph targets to MediaPipe's 52 live blendshapes.
 */
export async function loadCustomGlbMask(file: File): Promise<MaskInstance> {
  const loader = new GLTFLoader();
  const url = URL.createObjectURL(file);

  try {
    const gltf = await loader.loadAsync(url);
    const root = new THREE.Group();
    root.name = `mask-custom-${file.name}`;

    // Auto-center and normalize bounding box to ~0.20m human head size
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetScale = 0.21 / maxDim;

    gltf.scene.position.sub(center);
    const normalizedWrapper = new THREE.Group();
    normalizedWrapper.add(gltf.scene);
    normalizedWrapper.scale.setScalar(targetScale);
    root.add(normalizedWrapper);

    // Discover all morph-target meshes for automatic ARKit blendshape binding
    const morphMeshes: Array<{
      mesh: THREE.Mesh;
      lookup: Map<string, number>;
    }> = [];

    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
        const lookup = new Map<string, number>();
        for (const [name, idx] of Object.entries(obj.morphTargetDictionary)) {
          lookup.set(name.toLowerCase(), idx);
        }
        morphMeshes.push({ mesh: obj, lookup });
      }
    });

    const cleanName = file.name.replace(/\.(glb|gltf)$/i, '');
    const meta: MaskMeta = {
      id: `custom-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
      name: cleanName,
      tagline:
        morphMeshes.length > 0
          ? `Custom .glb · ${morphMeshes.length} rigged morph mesh(es)`
          : 'Custom .glb · Rigid head tracking',
      accent: '#a855f7',
      occlusionMode: 'full-head',
      isCustom: true,
    };

    return {
      meta,
      group: root,
      update(blendshapes: BlendshapeMap) {
        if (morphMeshes.length === 0) return;
        for (const { mesh, lookup } of morphMeshes) {
          const influences = mesh.morphTargetInfluences;
          if (!influences) continue;
          for (const key in blendshapes) {
            const idx = lookup.get(key.toLowerCase());
            if (idx !== undefined) {
              influences[idx] = blendshapes[key];
            }
          }
        }
      },
      dispose() {
        root.traverse((obj) => {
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
  } finally {
    URL.revokeObjectURL(url);
  }
}
