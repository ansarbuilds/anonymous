import * as THREE from 'three';

export type BlendshapeMap = Record<string, number>;

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
}

export interface TrackingFrame {
  hasFace: boolean;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  blendshapes: BlendshapeMap;
  landmarks: NormalizedLandmark[];
  inferenceMs: number;
}

export interface SmoothingConfig {
  /** Minimum cutoff frequency (Hz) for One Euro Filter — lower = smoother when still */
  minCutoff: number;
  /** Speed coefficient for One Euro Filter — higher = less lag on fast head turns */
  beta: number;
  /** Blendshape responsiveness multiplier (0.25 - 2.0) */
  blendshapeResponsiveness: number;
}

export const DEFAULT_SMOOTHING_CONFIG: SmoothingConfig = {
  minCutoff: 1.4,
  beta: 0.06,
  blendshapeResponsiveness: 1.0,
};

export const KEY_BLENDSHAPES = [
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'eyeWideLeft',
  'eyeWideRight',
  'browDownLeft',
  'browDownRight',
  'browInnerUp',
  'jawOpen',
  'mouthSmileLeft',
  'mouthSmileRight',
] as const;
