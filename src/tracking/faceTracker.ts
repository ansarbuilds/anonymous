import * as THREE from 'three';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import {
  BlendshapeSmoother,
  OneEuroFilterQuat,
  OneEuroFilterVec3,
} from './oneEuroFilter';
import {
  DEFAULT_SMOOTHING_CONFIG,
  type BlendshapeMap,
  type SmoothingConfig,
  type TrackingFrame,
} from './types';

export type TrackerStatus = 'idle' | 'loading' | 'ready' | 'error';

const WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const MIRROR_PAIRS: Array<[string, string]> = [
  ['eyeBlinkLeft', 'eyeBlinkRight'],
  ['eyeSquintLeft', 'eyeSquintRight'],
  ['eyeWideLeft', 'eyeWideRight'],
  ['eyeLookInLeft', 'eyeLookInRight'],
  ['eyeLookOutLeft', 'eyeLookOutRight'],
  ['eyeLookUpLeft', 'eyeLookUpRight'],
  ['eyeLookDownLeft', 'eyeLookDownRight'],
  ['browDownLeft', 'browDownRight'],
  ['browOuterUpLeft', 'browOuterUpRight'],
  ['cheekSquintLeft', 'cheekSquintRight'],
  ['mouthSmileLeft', 'mouthSmileRight'],
  ['mouthFrownLeft', 'mouthFrownRight'],
  ['mouthDimpleLeft', 'mouthDimpleRight'],
  ['mouthLowerDownLeft', 'mouthLowerDownRight'],
  ['mouthPressLeft', 'mouthPressRight'],
  ['mouthStretchLeft', 'mouthStretchRight'],
  ['mouthUpperUpLeft', 'mouthUpperUpRight'],
  ['noseSneerLeft', 'noseSneerRight'],
  ['jawLeft', 'jawRight'],
  ['mouthLeft', 'mouthRight'],
];

export class FaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private status: TrackerStatus = 'idle';
  private delegate: 'GPU' | 'CPU' = 'GPU';
  private lastVideoTime = -1;
  private lastTimestampMs = 0;

  private posFilter = new OneEuroFilterVec3(
    DEFAULT_SMOOTHING_CONFIG.minCutoff,
    DEFAULT_SMOOTHING_CONFIG.beta
  );
  private quatFilter = new OneEuroFilterQuat(
    DEFAULT_SMOOTHING_CONFIG.minCutoff * 1.15,
    DEFAULT_SMOOTHING_CONFIG.beta * 1.2
  );
  private blendSmoother = new BlendshapeSmoother();

  private tempMatrix = new THREE.Matrix4();
  private tempPos = new THREE.Vector3();
  private tempQuat = new THREE.Quaternion();
  private tempScale = new THREE.Vector3();
  private tempEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  private filteredPos = new THREE.Vector3(0, 0, -0.5);
  private filteredQuat = new THREE.Quaternion();
  private lastFrame: TrackingFrame = {
    hasFace: false,
    position: new THREE.Vector3(0, 0, -0.5),
    quaternion: new THREE.Quaternion(),
    blendshapes: {},
    landmarks: [],
    inferenceMs: 0,
  };

  getStatus(): TrackerStatus {
    return this.status;
  }

  getDelegate(): 'GPU' | 'CPU' {
    return this.delegate;
  }

  setSmoothing(config: SmoothingConfig): void {
    this.posFilter.setParams(config.minCutoff, config.beta);
    this.quatFilter.setParams(config.minCutoff * 1.15, config.beta * 1.2);
    this.blendSmoother.responsiveness = config.blendshapeResponsiveness;
  }

  resetFilters(): void {
    this.posFilter.reset();
    this.quatFilter.reset();
    this.blendSmoother.reset();
  }

  async init(): Promise<void> {
    if (this.status === 'ready' || this.status === 'loading') return;
    this.status = 'loading';

    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN);

      try {
        this.landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
        this.delegate = 'GPU';
      } catch {
        // Fallback to CPU delegate if WebGL GPU delegate is unavailable
        this.landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        });
        this.delegate = 'CPU';
      }

      this.status = 'ready';
    } catch (err) {
      this.status = 'error';
      throw err;
    }
  }

  detect(video: HTMLVideoElement, nowMs: number, mirrored: boolean): TrackingFrame {
    if (!this.landmarker || video.readyState < 2 || video.videoWidth === 0) {
      return this.lastFrame;
    }

    // Avoid redundant inference on duplicate video frames
    if (video.currentTime === this.lastVideoTime) {
      return this.lastFrame;
    }
    this.lastVideoTime = video.currentTime;

    const dtSec =
      this.lastTimestampMs > 0 ? Math.min((nowMs - this.lastTimestampMs) / 1000, 0.1) : 1 / 60;
    this.lastTimestampMs = nowMs;

    const t0 = performance.now();
    const result = this.landmarker.detectForVideo(video, nowMs);
    const inferenceMs = performance.now() - t0;

    const hasMatrix =
      result.facialTransformationMatrixes && result.facialTransformationMatrixes.length > 0;
    const hasLandmarks = result.faceLandmarks && result.faceLandmarks.length > 0;

    if (!hasMatrix || !hasLandmarks) {
      this.lastFrame = {
        ...this.lastFrame,
        hasFace: false,
        inferenceMs,
      };
      return this.lastFrame;
    }

    // MediaPipe outputs column-major 4x4 matrix in OpenGL camera space (centimeters)
    const matrixData = result.facialTransformationMatrixes[0].data;
    this.tempMatrix.fromArray(matrixData);
    this.tempMatrix.decompose(this.tempPos, this.tempQuat, this.tempScale);

    // Convert cm -> meters for Three.js scene matching MASK_SPEC.md
    this.tempPos.multiplyScalar(0.01);

    if (mirrored) {
      // Mirror across YZ plane: negate X position, yaw (Y), and roll (Z)
      this.tempPos.x = -this.tempPos.x;
      this.tempEuler.setFromQuaternion(this.tempQuat, 'YXZ');
      this.tempEuler.y = -this.tempEuler.y;
      this.tempEuler.z = -this.tempEuler.z;
      this.tempQuat.setFromEuler(this.tempEuler);
    }

    this.posFilter.filter(this.tempPos, dtSec, this.filteredPos);
    this.quatFilter.filter(this.tempQuat, dtSec, this.filteredQuat);

    const rawBlend: BlendshapeMap = {};
    const categories = result.faceBlendshapes?.[0]?.categories;
    if (categories) {
      for (let i = 0; i < categories.length; i++) {
        rawBlend[categories[i].categoryName] = categories[i].score;
      }
    }

    if (mirrored) {
      for (let i = 0; i < MIRROR_PAIRS.length; i++) {
        const [l, r] = MIRROR_PAIRS[i];
        const lv = rawBlend[l] ?? 0;
        const rv = rawBlend[r] ?? 0;
        rawBlend[l] = rv;
        rawBlend[r] = lv;
      }
    }

    const smoothedBlend = this.blendSmoother.filter(rawBlend, dtSec);

    this.lastFrame = {
      hasFace: true,
      position: this.filteredPos.clone(),
      quaternion: this.filteredQuat.clone(),
      blendshapes: smoothedBlend,
      landmarks: result.faceLandmarks[0],
      inferenceMs,
    };

    return this.lastFrame;
  }

  /**
   * Synthetic live tracking loop for Demo / Preview Mode (when webcam is off)
   * so streamers can preview masks, head occlusion, and ARKit blendshapes immediately.
   */
  generateDemoFrame(timeSec: number): TrackingFrame {
    const yaw = Math.sin(timeSec * 0.85) * 0.38;
    const pitch = Math.sin(timeSec * 0.55) * 0.14;
    const roll = Math.sin(timeSec * 0.42) * 0.08;

    this.tempEuler.set(pitch, yaw, roll, 'YXZ');
    this.tempQuat.setFromEuler(this.tempEuler);
    this.tempPos.set(
      Math.sin(timeSec * 0.6) * 0.025,
      Math.cos(timeSec * 0.7) * 0.012,
      -0.46
    );

    // Periodic blink every ~3.4s
    const blinkPhase = timeSec % 3.4;
    const blink = blinkPhase > 3.22 ? Math.sin(((blinkPhase - 3.22) / 0.18) * Math.PI) : 0;

    // Expressive squint + brow scowl + talking cadence
    const squint = Math.max(0, Math.sin(timeSec * 1.15 - 0.8)) * 0.72;
    const wide = Math.max(0, Math.sin(timeSec * 0.75 + 1.8)) * 0.45;
    const browDown = Math.max(0, Math.sin(timeSec * 0.95)) * 0.78;
    const jawOpen =
      Math.max(0, Math.sin(timeSec * 4.4) * Math.sin(timeSec * 1.3)) * 0.65;

    const blendshapes: BlendshapeMap = {
      eyeBlinkLeft: blink,
      eyeBlinkRight: blink,
      eyeSquintLeft: squint,
      eyeSquintRight: squint,
      eyeWideLeft: wide,
      eyeWideRight: wide,
      browDownLeft: browDown,
      browDownRight: browDown,
      browInnerUp: Math.max(0, -Math.sin(timeSec * 0.95)) * 0.4,
      jawOpen,
      jawLeft: Math.sin(timeSec * 1.7) * 0.12,
      jawRight: Math.max(0, -Math.sin(timeSec * 1.7)) * 0.12,
      mouthSmileLeft: Math.max(0, Math.sin(timeSec * 0.65)) * 0.35,
      mouthSmileRight: Math.max(0, Math.sin(timeSec * 0.65)) * 0.35,
      mouthFrownLeft: browDown * 0.25,
      mouthFrownRight: browDown * 0.25,
    };

    return {
      hasFace: true,
      position: this.tempPos.clone(),
      quaternion: this.tempQuat.clone(),
      blendshapes,
      landmarks: [],
      inferenceMs: 3.2,
    };
  }

  dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
    this.status = 'idle';
  }
}
