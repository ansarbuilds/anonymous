import * as THREE from 'three';
import type { BlendshapeMap } from './types';

function computeAlpha(cutoffHz: number, dtSec: number): number {
  const safeCutoff = Math.max(0.01, cutoffHz);
  const tau = 1.0 / (2.0 * Math.PI * safeCutoff);
  return 1.0 / (1.0 + tau / Math.max(dtSec, 1e-4));
}

/**
 * 1D One Euro Filter (Casiez et al., CHI 2012)
 * Adaptive low-pass filter that eliminates micro-jitter while still,
 * and increases cutoff frequency during rapid movement for minimal lag.
 */
export class OneEuroFilter1D {
  private xPrev: number | null = null;
  private dxPrev = 0;

  constructor(
    public minCutoff = 1.4,
    public beta = 0.06,
    public dCutoff = 1.0
  ) {}

  reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
  }

  filter(value: number, dtSec: number): number {
    if (this.xPrev === null || dtSec <= 0) {
      this.xPrev = value;
      this.dxPrev = 0;
      return value;
    }

    const dx = (value - this.xPrev) / dtSec;
    const alphaD = computeAlpha(this.dCutoff, dtSec);
    const dxHat = alphaD * dx + (1 - alphaD) * this.dxPrev;

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const alpha = computeAlpha(cutoff, dtSec);
    const xHat = alpha * value + (1 - alpha) * this.xPrev;

    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }
}

export class OneEuroFilterVec3 {
  private fx: OneEuroFilter1D;
  private fy: OneEuroFilter1D;
  private fz: OneEuroFilter1D;

  constructor(minCutoff = 1.4, beta = 0.06, dCutoff = 1.0) {
    this.fx = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fz = new OneEuroFilter1D(minCutoff, beta, dCutoff);
  }

  setParams(minCutoff: number, beta: number): void {
    this.fx.minCutoff = this.fy.minCutoff = this.fz.minCutoff = minCutoff;
    this.fx.beta = this.fy.beta = this.fz.beta = beta;
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
  }

  filter(input: THREE.Vector3, dtSec: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(
      this.fx.filter(input.x, dtSec),
      this.fy.filter(input.y, dtSec),
      this.fz.filter(input.z, dtSec)
    );
  }
}

export class OneEuroFilterQuat {
  private fx: OneEuroFilter1D;
  private fy: OneEuroFilter1D;
  private fz: OneEuroFilter1D;
  private fw: OneEuroFilter1D;
  private prev = new THREE.Quaternion();
  private initialized = false;

  constructor(minCutoff = 1.6, beta = 0.08, dCutoff = 1.0) {
    this.fx = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fz = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fw = new OneEuroFilter1D(minCutoff, beta, dCutoff);
  }

  setParams(minCutoff: number, beta: number): void {
    this.fx.minCutoff = this.fy.minCutoff = this.fz.minCutoff = this.fw.minCutoff = minCutoff;
    this.fx.beta = this.fy.beta = this.fz.beta = this.fw.beta = beta;
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
    this.fw.reset();
    this.initialized = false;
  }

  filter(input: THREE.Quaternion, dtSec: number, out = new THREE.Quaternion()): THREE.Quaternion {
    let qx = input.x;
    let qy = input.y;
    let qz = input.z;
    let qw = input.w;

    // Maintain shortest-arc hemisphere continuity
    if (this.initialized) {
      const dot = qx * this.prev.x + qy * this.prev.y + qz * this.prev.z + qw * this.prev.w;
      if (dot < 0) {
        qx = -qx;
        qy = -qy;
        qz = -qz;
        qw = -qw;
      }
    }

    out.set(
      this.fx.filter(qx, dtSec),
      this.fy.filter(qy, dtSec),
      this.fz.filter(qz, dtSec),
      this.fw.filter(qw, dtSec)
    ).normalize();

    this.prev.copy(out);
    this.initialized = true;
    return out;
  }
}

const FAST_CHANNELS = new Set([
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeWideLeft',
  'eyeWideRight',
  'jawOpen',
]);

/**
 * Adaptive attack/decay exponential smoother for 52 ARKit blendshapes.
 * Fast attack on eye blinks and jaw open; smooth decay on brows & cheeks.
 */
export class BlendshapeSmoother {
  private values: BlendshapeMap = {};
  public responsiveness = 1.0;

  reset(): void {
    this.values = {};
  }

  filter(raw: BlendshapeMap, dtSec: number): BlendshapeMap {
    const dtNorm = Math.min(Math.max(dtSec * 60, 0.25), 3.0);
    const out: BlendshapeMap = {};

    for (const key in raw) {
      const target = raw[key];
      const prev = this.values[key] ?? target;
      const isRising = target > prev;
      const isFast = FAST_CHANNELS.has(key);

      const baseRate = isFast
        ? isRising
          ? 0.72
          : 0.52
        : isRising
          ? 0.48
          : 0.34;

      const alpha = Math.min(1, baseRate * this.responsiveness * dtNorm);
      const next = prev + (target - prev) * alpha;
      this.values[key] = next;
      out[key] = next;
    }

    return out;
  }
}
