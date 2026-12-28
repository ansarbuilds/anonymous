import * as THREE from 'three';
import type { TrackingFrame } from '../tracking/types';
import {
  type BackgroundMode,
  type MaskInstance,
  type MaskTransform,
  type OcclusionMode,
} from './masks/types';

export interface SceneSettings {
  fov: number;
  mirrored: boolean;
  backgroundMode: BackgroundMode;
  occlusionEnabled: boolean;
  showOcclusionWireframe: boolean;
  ambientLightSync: boolean;
  lightIntensity: number;
}

export const DEFAULT_SCENE_SETTINGS: SceneSettings = {
  fov: 52,
  mirrored: true,
  backgroundMode: 'webcam',
  occlusionEnabled: true,
  showOcclusionWireframe: false,
  ambientLightSync: true,
  lightIntensity: 1.15,
};

function createOcclusionGeometry(mode: 'full-head' | 'upper-head'): THREE.BufferGeometry {
  const thetaLength = mode === 'upper-head' ? Math.PI * 0.54 : Math.PI;
  const geo = new THREE.SphereGeometry(0.088, 32, 24, 0, Math.PI * 2, 0, thetaLength);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) * 0.85,
      pos.getY(i) * 1.14,
      pos.getZ(i) * 0.98 - 0.008
    );
  }
  geo.computeVertexNormals();
  return geo;
}

export class SceneManager {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  // Separate orthographic pass for crisp aspect-matched webcam video background
  private bgScene: THREE.Scene;
  private bgCamera: THREE.OrthographicCamera;
  private bgPlane: THREE.Mesh;
  private bgMat: THREE.MeshBasicMaterial;
  private videoTexture: THREE.VideoTexture | null = null;

  // 3D Head Anchor hierarchy
  private headGroup: THREE.Group;
  private maskOffsetGroup: THREE.Group;
  private occlusionMesh: THREE.Mesh;
  private occlusionWireMesh: THREE.Mesh;
  private fullHeadOccGeo: THREE.BufferGeometry;
  private upperHeadOccGeo: THREE.BufferGeometry;
  private currentMask: MaskInstance | null = null;

  // Lighting rig
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ambientColor = new THREE.Color(0xcbd5e1);
  private targetAmbientColor = new THREE.Color(0xcbd5e1);
  private sampleCanvas: HTMLCanvasElement;
  private sampleCtx: CanvasRenderingContext2D;
  private lastSampleMs = 0;

  private settings: SceneSettings = { ...DEFAULT_SCENE_SETTINGS };
  private width = 1280;
  private height = 720;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    // Background scene
    this.bgScene = new THREE.Scene();
    this.bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.bgMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      depthWrite: false,
    });
    this.bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgMat);
    this.bgScene.add(this.bgPlane);

    // Main 3D AR scene
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      this.settings.fov,
      this.width / this.height,
      0.05,
      10
    );
    this.camera.position.set(0, 0, 0);

    // 3-point studio lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xdce6f7, 0x1e2230, 0.9);
    this.keyLight = new THREE.DirectionalLight(0xfff8f0, 1.85);
    this.keyLight.position.set(0.7, 1.1, 1.4);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 1.1);
    this.rimLight.position.set(-1.1, 0.6, -0.9);

    this.scene.add(this.hemiLight, this.keyLight, this.rimLight);

    // Head anchor group (driven by MediaPipe 4x4 matrix)
    this.headGroup = new THREE.Group();
    this.headGroup.visible = false;
    this.scene.add(this.headGroup);

    // Invisible Head Occlusion Mesh (writes to depth buffer only, renderOrder = -1)
    this.fullHeadOccGeo = createOcclusionGeometry('full-head');
    this.upperHeadOccGeo = createOcclusionGeometry('upper-head');

    const occlusionMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
    });
    this.occlusionMesh = new THREE.Mesh(this.fullHeadOccGeo, occlusionMat);
    this.occlusionMesh.renderOrder = -1;
    this.headGroup.add(this.occlusionMesh);

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.35,
    });
    this.occlusionWireMesh = new THREE.Mesh(this.fullHeadOccGeo, wireMat);
    this.occlusionWireMesh.visible = false;
    this.headGroup.add(this.occlusionWireMesh);

    // User-calibratable offset group holding the active 3D mask
    this.maskOffsetGroup = new THREE.Group();
    this.headGroup.add(this.maskOffsetGroup);

    // Offscreen 8x8 sampler for ambient webcam room lighting sync
    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = 8;
    this.sampleCanvas.height = 8;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true })!;
  }

  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  setVideoSource(video: HTMLVideoElement | null): void {
    if (this.videoTexture) {
      this.videoTexture.dispose();
      this.videoTexture = null;
    }
    if (video) {
      this.videoTexture = new THREE.VideoTexture(video);
      this.videoTexture.colorSpace = THREE.SRGBColorSpace;
      this.videoTexture.minFilter = THREE.LinearFilter;
      this.videoTexture.magFilter = THREE.LinearFilter;
      this.bgMat.map = this.videoTexture;
      this.bgMat.needsUpdate = true;
    } else {
      this.bgMat.map = null;
      this.bgMat.needsUpdate = true;
    }
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  updateSettings(partial: Partial<SceneSettings>): void {
    this.settings = { ...this.settings, ...partial };
    if (partial.fov !== undefined) {
      this.camera.fov = this.settings.fov;
      this.camera.updateProjectionMatrix();
    }
    this.keyLight.intensity = 1.6 * this.settings.lightIntensity;
    this.rimLight.intensity = 0.95 * this.settings.lightIntensity;
    this.hemiLight.intensity = 0.85 * this.settings.lightIntensity;
    this.applyOcclusionVisibility();
  }

  setMaskTransform(transform: MaskTransform): void {
    this.maskOffsetGroup.position.set(
      transform.offsetX,
      transform.offsetY,
      transform.offsetZ
    );
    this.maskOffsetGroup.rotation.set(
      THREE.MathUtils.degToRad(transform.rotX),
      THREE.MathUtils.degToRad(transform.rotY),
      THREE.MathUtils.degToRad(transform.rotZ)
    );
    this.maskOffsetGroup.scale.setScalar(transform.scale);
  }

  setMask(mask: MaskInstance | null): void {
    if (this.currentMask) {
      this.maskOffsetGroup.remove(this.currentMask.group);
      this.currentMask.dispose();
      this.currentMask = null;
    }
    this.currentMask = mask;
    if (mask) {
      this.maskOffsetGroup.add(mask.group);
      this.setOcclusionMode(mask.meta.occlusionMode);
    } else {
      this.setOcclusionMode('none');
    }
  }

  private setOcclusionMode(mode: OcclusionMode): void {
    if (mode === 'upper-head') {
      this.occlusionMesh.geometry = this.upperHeadOccGeo;
      this.occlusionWireMesh.geometry = this.upperHeadOccGeo;
    } else {
      this.occlusionMesh.geometry = this.fullHeadOccGeo;
      this.occlusionWireMesh.geometry = this.fullHeadOccGeo;
    }
    this.applyOcclusionVisibility();
  }

  private applyOcclusionVisibility(): void {
    const mode = this.currentMask?.meta.occlusionMode ?? 'none';
    const active = this.settings.occlusionEnabled && mode !== 'none';
    this.occlusionMesh.visible = active;
    this.occlusionWireMesh.visible = active && this.settings.showOcclusionWireframe;
  }

  private updateVideoAspect(video: HTMLVideoElement | null): void {
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;
    const videoAspect = video.videoWidth / video.videoHeight;
    const canvasAspect = this.width / this.height;

    let scaleX = 1;
    let scaleY = 1;
    if (videoAspect > canvasAspect) {
      scaleX = videoAspect / canvasAspect;
    } else {
      scaleY = canvasAspect / videoAspect;
    }
    this.bgPlane.scale.set(this.settings.mirrored ? -scaleX : scaleX, scaleY, 1);
  }

  private sampleAmbientFromVideo(video: HTMLVideoElement | null, nowMs: number): void {
    if (
      !this.settings.ambientLightSync ||
      !video ||
      video.readyState < 2 ||
      nowMs - this.lastSampleMs < 120
    ) {
      return;
    }
    this.lastSampleMs = nowMs;
    try {
      this.sampleCtx.drawImage(video, 0, 0, 8, 8);
      const data = this.sampleCtx.getImageData(0, 0, 8, 8).data;
      let r = 0;
      let g = 0;
      let b = 0;
      const count = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
      }
      // Blend 55% neutral studio white + 45% room RGB so mask stays legible in dark rooms
      this.targetAmbientColor.setRGB(
        0.55 + (r / count / 255) * 0.45,
        0.55 + (g / count / 255) * 0.45,
        0.55 + (b / count / 255) * 0.45
      );
    } catch {
      // Ignore transient drawImage errors
    }
  }

  render(frame: TrackingFrame, video: HTMLVideoElement | null, nowMs: number): void {
    this.sampleAmbientFromVideo(video, nowMs);
    this.ambientColor.lerp(this.targetAmbientColor, 0.08);
    this.hemiLight.color.copy(this.ambientColor);

    this.headGroup.visible = frame.hasFace;
    if (frame.hasFace) {
      this.headGroup.position.copy(frame.position);
      this.headGroup.quaternion.copy(frame.quaternion);
      this.currentMask?.update(frame.blendshapes, nowMs * 0.001);
    }

    // Clear according to selected background / chroma-key mode
    if (this.settings.backgroundMode === 'chroma-green') {
      this.renderer.setClearColor(0x00ff00, 1);
      this.renderer.clear(true, true, true);
    } else if (this.settings.backgroundMode === 'chroma-magenta') {
      this.renderer.setClearColor(0xff00ff, 1);
      this.renderer.clear(true, true, true);
    } else if (this.settings.backgroundMode === 'transparent') {
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear(true, true, true);
    } else {
      // Live webcam background (or studio dark backdrop in demo mode)
      this.renderer.setClearColor(0x090b10, 1);
      this.renderer.clear(true, true, true);
      if (this.videoTexture && video && video.readyState >= 2) {
        this.updateVideoAspect(video);
        this.renderer.render(this.bgScene, this.bgCamera);
        this.renderer.clearDepth();
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.currentMask?.dispose();
    this.videoTexture?.dispose();
    this.fullHeadOccGeo.dispose();
    this.upperHeadOccGeo.dispose();
    this.bgPlane.geometry.dispose();
    this.bgMat.dispose();
    this.renderer.dispose();
  }
}
