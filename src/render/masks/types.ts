import type * as THREE from 'three';
import type { BlendshapeMap } from '../../tracking/types';

export type OcclusionMode = 'full-head' | 'upper-head' | 'none';

export type BackgroundMode =
  | 'webcam'
  | 'chroma-green'
  | 'chroma-magenta'
  | 'transparent';

export interface MaskTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

export const DEFAULT_MASK_TRANSFORM: MaskTransform = {
  scale: 1.0,
  offsetX: 0,
  offsetY: 0.005,
  offsetZ: 0.0,
  rotX: 0,
  rotY: 0,
  rotZ: 0,
};

export interface MaskMeta {
  id: string;
  name: string;
  tagline: string;
  accent: string;
  occlusionMode: OcclusionMode;
  isCustom?: boolean;
  defaultTransform?: Partial<MaskTransform>;
}

export interface MaskInstance {
  meta: MaskMeta;
  group: THREE.Group;
  update: (blendshapes: BlendshapeMap, timeSec: number) => void;
  dispose: () => void;
}
