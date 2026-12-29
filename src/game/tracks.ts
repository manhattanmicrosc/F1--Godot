import * as THREE from 'three';
import { TRACKS, getTrackById } from './trackDefinitions';
import { TrackDefinition } from './types';

export { TRACKS, getTrackById };

export interface TrackSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  nx: number;
  ny: number;
  nz: number;
  curvature: number;
  bank: number;
  width: number;
  s: number;
  dist: number;
}

export interface AnalyticalSurfaceHit {
  y: number;
  splineY: number;
  nx: number;
  ny: number;
  nz: number;
  s: number;
  ribbonLat: number;
  bank: number;
  nearEdge: boolean;
  offTrack: boolean;
  onRampOrCrest: boolean;
}

/**
 * Shared vertical offsets (meters) relative to spline centerline Y.
 * Both track mesh generation (trackBuilder.ts) and physics grounding (physics.ts)
 * read these exact constants so tires sit flush on the surface with zero sinking or floating.
 */
export const TRACK_SURFACE_Y = {
  asphalt: 0.04,
  verge: 0.02,
  gravel: 0.0,
  pitLane: 0.042,
  lineStripe: 0.052,
  terrainClearance: 2.4,
} as const;

export class TrackData {
  readonly def: TrackDefinition;
  readonly curve: THREE.CatmullRomCurve3;
  readonly totalLength: number;
  readonly sampleCount: number;
  readonly posX: Float32Array;
  readonly posY: Float32Array;
  readonly posZ: Float32Array;
  readonly tanX: Float32Array;
  readonly tanY: Float32Array;
  readonly tanZ: Float32Array;
  readonly normX: Float32Array;
  readonly normY: Float32Array;
  readonly normZ: Float32Array;
  readonly flatNormX: Float32Array;
  readonly flatNormZ: Float32Array;
  readonly curvature: Float32Array;
  readonly bank: Float32Array;
  readonly pitOffset: Float32Array;
  readonly isPitActive: Uint8Array;
  readonly kerbLeft: Uint8Array;
  readonly kerbRight: Uint8Array;
  readonly isDrsZone: Uint8Array;
  readonly aiSpeedProfile: Float32Array;
  readonly aiLineOffset: Float32Array;
  readonly rubberGrip: Float32Array;
  readonly lineWetness: Float32Array;
  readonly leftBarrierLat: Float32Array;
  readonly rightBarrierLat: Float32Array;
  readonly stepMeters: number;

  private _tempPt = new THREE.Vector3();
  private _tempTan = new THREE.Vector3();

  constructor(def: TrackDefinition, sampleCount?: number) {
    this.def = def;
    this.sampleCount =
      sampleCount ?? Math.min(2400, Math.max(960, Math.round(def.lengthMeters / 6.2)));

    const n = this.sampleCount;
    const pts = def.controlPoints.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
    this.totalLength = this.curve.getLength();
    this.stepMeters = this.totalLength / n;

    this.posX = new Float32Array(n);
    this.posY = new Float32Array(n);
    this.posZ = new Float32Array(n);
    this.tanX = new Float32Array(n);
    this.tanY = new Float32Array(n);
    this.tanZ = new Float32Array(n);
    this.normX = new Float32Array(n);
    this.normY = new Float32Array(n);
    this.normZ = new Float32Array(n);
    this.flatNormX = new Float32Array(n);
    this.flatNormZ = new Float32Array(n);
    this.curvature = new Float32Array(n);
    this.bank = new Float32Array(n);
    this.pitOffset = new Float32Array(n);
    this.isPitActive = new Uint8Array(n);
    this.kerbLeft = new Uint8Array(n);
    this.kerbRight = new Uint8Array(n);
    this.isDrsZone = new Uint8Array(n);
    this.aiSpeedProfile = new Float32Array(n);
    this.aiLineOffset = new Float32Array(n);
    this.rubberGrip = new Float32Array(n);
    this.lineWetness = new Float32Array(n);
    this.leftBarrierLat = new Float32Array(n);
    this.rightBarrierLat = new Float32Array(n);

    const defaultBankSpan = def.bankingSpan ?? 0.048;

    for (let i = 0; i < n; i++) {
      const s = i / n;
      this.curve.getPointAt(s, this._tempPt);
      this.curve.getTangentAt(s, this._tempTan).normalize();

      this.posX[i] = this._tempPt.x;
      this.posY[i] = this._tempPt.y;
      this.posZ[i] = this._tempPt.z;

      this.tanX[i] = this._tempTan.x;
      this.tanY[i] = this._tempTan.y;
      this.tanZ[i] = this._tempTan.z;

      let b = 0;
      if (def.bankingPoints) {
        for (const bp of def.bankingPoints) {
          const d = wrapDiff(s, bp.s);
          const spanB = bp.span ?? defaultBankSpan;
          if (Math.abs(d) < spanB) {
            const w = Math.cos((d / spanB) * Math.PI * 0.5);
            b += bp.angle * w * w;
          }
        }
      }
      // Clamp banking to realistic FIA/oval limits so cars stay physically grounded
      this.bank[i] = Math.max(-0.55, Math.min(0.55, b));

      const rx = -this._tempTan.z;
      const rz = this._tempTan.x;
      const rLen = Math.hypot(rx, rz) || 1;
      const fx = rx / rLen;
      const fz = rz / rLen;
      this.flatNormX[i] = fx;
      this.flatNormZ[i] = fz;

      const cosB = Math.cos(this.bank[i]);
      this.normX[i] = fx * cosB;
      this.normY[i] = Math.sin(this.bank[i]);
      this.normZ[i] = fz * cosB;

      for (const z of def.drsZones) {
        if (inWrapRange(s, z.startS, z.endS)) {
          this.isDrsZone[i] = 1;
        }
      }
    }

    const rawCurv = new Float32Array(n);
    const span = Math.max(2, Math.round(n / 360));
    for (let i = 0; i < n; i++) {
      const prev = (i - span + n) % n;
      const next = (i + span) % n;
      const a1 = Math.atan2(this.tanX[prev], this.tanZ[prev]);
      const a2 = Math.atan2(this.tanX[next], this.tanZ[next]);
      let da = a2 - a1;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      rawCurv[i] = da / (2 * span * this.stepMeters);
    }

    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -3; k <= 3; k++) {
        sum += rawCurv[(i + k + n) % n];
      }
      const c = sum / 7;
      this.curvature[i] = c;

      if (c > 0.005) {
        this.kerbLeft[i] = 1;
      } else if (c < -0.005) {
        this.kerbRight[i] = 1;
      }

      const prevC = rawCurv[(i - Math.round(n * 0.014) + n) % n];
      const nextC = rawCurv[(i + Math.round(n * 0.012)) % n];
      if (prevC > 0.007 && Math.abs(c) < 0.005) this.kerbRight[i] = 1;
      if (prevC < -0.007 && Math.abs(c) < 0.005) this.kerbLeft[i] = 1;
      if (nextC > 0.0082 && Math.abs(c) < 0.0045) this.kerbRight[i] = 1;
      if (nextC < -0.0082 && Math.abs(c) < 0.0045) this.kerbLeft[i] = 1;
    }

    const pitHalfSep = def.width * 0.5 + 8.6;
    for (let i = 0; i < n; i++) {
      const s = i / n;
      if (inWrapRange(s, def.pitLaneStartS, def.pitLaneEndS)) {
        this.isPitActive[i] = 1;
        const dFromStart = forwardWrapDist(def.pitLaneStartS, s);
        const totalPitLen = forwardWrapDist(def.pitLaneStartS, def.pitLaneEndS);
        const t = dFromStart / totalPitLen;
        let ramp = 1;
        if (t < 0.14) {
          ramp = smoothstep01(t / 0.14);
        } else if (t > 0.86) {
          ramp = smoothstep01((1 - t) / 0.14);
        }
        this.pitOffset[i] =
          def.pitSide * (def.width * 0.35 + (pitHalfSep - def.width * 0.35) * ramp);
      }
    }

    // Optimal AI speed profile factoring banking camber & elevation slope
    const maxStraightMs = 107.0;
    for (let i = 0; i < n; i++) {
      const absC = Math.abs(this.curvature[i]);
      if (absC < 0.001) {
        this.aiSpeedProfile[i] = maxStraightMs;
      } else {
        // Check if banking tilts toward the inside of the corner
        const camberDir = Math.sign(this.bank[i]) === -Math.sign(this.curvature[i]) ? 1 : -0.45;
        const bankAssist = Math.abs(Math.sin(this.bank[i])) * 6.8 * camberDir;
        let vEst = 66;
        for (let iter = 0; iter < 5; iter++) {
          const latG = Math.max(1.9, 3.05 + bankAssist + Math.min(4.15, (vEst / 74) * 4.15));
          vEst = Math.sqrt((latG * 9.81) / absC);
        }
        this.aiSpeedProfile[i] = Math.min(maxStraightMs, Math.max(26, vEst));
      }
    }

    const ds = this.stepMeters;
    const baseBrakeDecel = 47.0;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const next = (i + 1) % n;
        const vNext = this.aiSpeedProfile[next];
        const slopeDecel = Math.max(30, baseBrakeDecel + this.tanY[i] * 9.81);
        const vAllow = Math.sqrt(Math.max(140, vNext * vNext + 2 * slopeDecel * ds));
        if (vAllow < this.aiSpeedProfile[i]) this.aiSpeedProfile[i] = vAllow;
      }
    }

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const prev = (i - 1 + n) % n;
        const vPrev = this.aiSpeedProfile[prev];
        const slopeAccel = Math.max(6.2, 23.0 - (vPrev / 107.0) * 13.6 - this.tanY[i] * 9.81);
        const vAccel = Math.sqrt(vPrev * vPrev + 2 * slopeAccel * ds);
        if (vAccel < this.aiSpeedProfile[i]) this.aiSpeedProfile[i] = vAccel;
      }
    }

    // Optimal out-in-out racing line offset (respecting narrower circuits like Monaco)
    const lineRaw = new Float32Array(n);
    const maxOff = def.width * (this.hasGravel() ? 0.39 : 0.35);
    const lookSamples = Math.round(n * 0.019);
    const exitLookSamples = Math.round(n * 0.014);
    for (let i = 0; i < n; i++) {
      const cHere = this.curvature[i];
      const cAhead = this.curvature[(i + lookSamples) % n];
      const cBehind = this.curvature[(i - exitLookSamples + n) % n];
      if (Math.abs(cHere) > 0.0034) {
        // Clip apex on the inside of the turn
        lineRaw[i] = -Math.sign(cHere) * Math.min(maxOff, Math.abs(cHere) * 355);
      } else if (Math.abs(cAhead) > 0.0052) {
        // Swing wide on entry to open the corner radius
        lineRaw[i] = Math.sign(cAhead) * maxOff * 0.82;
      } else if (Math.abs(cBehind) > 0.0058) {
        // Track out wide on corner exit to maximize acceleration
        lineRaw[i] = Math.sign(cBehind) * maxOff * 0.72;
      } else {
        lineRaw[i] = 0;
      }
    }

    for (let i = 0; i < n; i++) {
      let sum = 0;
      let wSum = 0;
      for (let k = -8; k <= 8; k++) {
        const w = 9 - Math.abs(k);
        sum += lineRaw[(i + k + n) % n] * w;
        wSum += w;
      }
      this.aiLineOffset[i] = sum / wSum;
    }

    // Compute smooth, non-self-intersecting left/right barrier lateral bounds (single source of truth
    // shared by trackBuilder.ts visual walls and physics.ts 4-corner rigid-body collision).
    const baseBarrier = this.getBarrierOffset();
    const minClear = def.width * 0.5 + this.getKerbWidth() + 0.72;
    const rawL = new Float32Array(n);
    const rawR = new Float32Array(n);
    const totalPitLen = Math.max(0.001, forwardWrapDist(def.pitLaneStartS, def.pitLaneEndS));

    for (let i = 0; i < n; i++) {
      let lMag = baseBarrier;
      let rMag = baseBarrier;

      // Smooth pit-lane flare outward on pitSide
      if (this.isPitActive[i] === 1) {
        const s = i / n;
        const t = forwardWrapDist(def.pitLaneStartS, s) / totalPitLen;
        let blend = 1;
        if (t < 0.14) blend = smoothstep01(t / 0.14);
        else if (t > 0.86) blend = smoothstep01((1 - t) / 0.14);
        const pitTarget = Math.max(baseBarrier, Math.abs(this.pitOffset[i]) + 5.55);
        const flared = baseBarrier + (pitTarget - baseBarrier) * blend;
        if (def.pitSide < 0) lMag = flared;
        else rMag = flared;
      }

      // Continuous inside-bend curvature clamp (prevents inner-apex swallowtail spikes at Monza chicanes & hairpins)
      const c = this.curvature[i];
      if (c > 0.014) {
        // Left turn: inside is left (-flatNorm)
        const maxR = Math.max(minClear, 0.72 / c);
        lMag = Math.min(lMag, maxR);
      } else if (c < -0.014) {
        // Right turn: inside is right (+flatNorm)
        const maxR = Math.max(minClear, 0.72 / -c);
        rMag = Math.min(rMag, maxR);
      }

      rawL[i] = lMag;
      rawR[i] = rMag;
    }

    // Multi-pass wrapped Gaussian smoothing kills sudden step changes / jagged inward teeth
    const smoothPass = (src: Float32Array, dst: Float32Array, radius: number) => {
      for (let i = 0; i < n; i++) {
        let sum = 0;
        let wSum = 0;
        for (let k = -radius; k <= radius; k++) {
          const w = radius + 1 - Math.abs(k);
          sum += src[(i + k + n) % n] * w;
          wSum += w;
        }
        dst[i] = Math.max(minClear, sum / wSum);
      }
    };
    const tmpL = new Float32Array(n);
    const tmpR = new Float32Array(n);
    smoothPass(rawL, tmpL, 6);
    smoothPass(tmpL, rawL, 6);
    smoothPass(rawR, tmpR, 6);
    smoothPass(tmpR, rawR, 6);

    // Adjacent hairpin leg clearance test (keeps barriers smoothly away from neighboring track legs)
    const minDistSq = (minClear + 0.35) * (minClear + 0.35);
    const checkWindow = Math.min(Math.floor(n * 0.25), 48);
    const minSkip = Math.max(5, Math.round(28 / Math.max(1, this.stepMeters)));
    for (let i = 0; i < n; i++) {
      const px = this.posX[i];
      const py = this.posY[i];
      const pz = this.posZ[i];
      const nx = this.flatNormX[i];
      const nz = this.flatNormZ[i];
      for (const side of [-1, 1] as const) {
        if (this.isPitActive[i] === 1 && side === def.pitSide) continue;
        let allowed = side < 0 ? rawL[i] : rawR[i];
        if (allowed <= minClear + 0.05) continue;
        for (let d = -checkWindow; d <= checkWindow; d++) {
          if (Math.abs(d) < minSkip) continue;
          const j = (i + d + n) % n;
          if (Math.abs(this.posY[j] - py) > 4.5) continue;
          const wx = px + nx * side * allowed;
          const wz = pz + nz * side * allowed;
          const dx = wx - this.posX[j];
          const dz = wz - this.posZ[j];
          if (dx * dx + dz * dz < minDistSq) {
            const proj = (this.posX[j] - px) * (nx * side) + (this.posZ[j] - pz) * (nz * side);
            if (proj > minClear) {
              allowed = Math.min(allowed, Math.max(minClear, proj - minClear * 0.72));
            }
          }
        }
        if (side < 0) rawL[i] = allowed;
        else rawR[i] = allowed;
      }
    }

    // Final smooth pass so hairpin clamping transitions seamlessly
    smoothPass(rawL, this.leftBarrierLat, 5);
    smoothPass(rawR, this.rightBarrierLat, 5);

    // Hard safety cap: never allow smoothing to pull an inside apex wall past the corner turning radius
    for (let i = 0; i < n; i++) {
      let lMag = Math.max(minClear, this.leftBarrierLat[i]);
      let rMag = Math.max(minClear, this.rightBarrierLat[i]);
      const c = this.curvature[i];
      if (c > 0.012) {
        lMag = Math.min(lMag, Math.max(minClear, 0.72 / c));
      } else if (c < -0.012) {
        rMag = Math.min(rMag, Math.max(minClear, 0.72 / -c));
      }
      this.leftBarrierLat[i] = -lMag;
      this.rightBarrierLat[i] = rMag;
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Per-Track Structural & Surface Helpers (Single Source of Truth)           */
  /* -------------------------------------------------------------------------- */

  getRunoffWidth(): number {
    if (this.def.runoffWidth !== undefined) return this.def.runoffWidth;
    return this.def.id === 'monaco' ? 2.8 : 7.8;
  }

  getBarrierOffset(): number {
    return this.def.width * 0.5 + this.getRunoffWidth() + 0.55;
  }

  /**
   * Signed smooth barrier bounds [leftWallLat (<0), rightWallLat (>0)] at sample index.
   * Shared identically between visual walls (trackBuilder.ts) and physics (physics.ts).
   */
  getSmoothedBarrierLat(idx: number, side: -1 | 1): number {
    const i = ((idx % this.sampleCount) + this.sampleCount) % this.sampleCount;
    return side < 0 ? this.leftBarrierLat[i] : this.rightBarrierLat[i];
  }

  getWallHeight(): number {
    return this.def.wallHeight ?? 1.65;
  }

  getKerbWidth(): number {
    return this.def.kerbWidth ?? 1.45;
  }

  getKerbHeight(): number {
    return this.def.kerbHeight ?? 0.085;
  }

  hasGravel(): boolean {
    return this.def.hasGravel ?? this.def.id !== 'monaco';
  }

  getGravelGrip(): number {
    return this.def.gravelGrip ?? 0.44;
  }

  getGravelDrag(): number {
    return this.def.gravelDrag ?? 5.8;
  }

  getKerbGrip(): number {
    return this.def.kerbGrip ?? 0.90;
  }

  getKerbBump(): number {
    return this.def.kerbBump ?? 0.04;
  }

  /**
   * Exact height offset relative to the spline centerline height (meters) for any
   * lateral offset across asphalt, kerb, verge, gravel runoff, or pit lane.
   */
  getSurfaceOffsetAtIndex(idx: number, lateral: number): number {
    const halfW = this.def.width * 0.5;
    const absLat = Math.abs(lateral);
    const kerbW = this.getKerbWidth();
    const kerbH = this.getKerbHeight();

    // Active pit lane ribbon
    if (this.isPitActive[idx]) {
      const pitCenter = this.pitOffset[idx];
      if (Math.abs(lateral - pitCenter) <= 4.3) {
        return TRACK_SURFACE_Y.pitLane;
      }
    }

    // Main asphalt racing surface
    if (absLat <= halfW) {
      return TRACK_SURFACE_Y.asphalt;
    }

    // 3D beveled kerb shoulder (when active on this side)
    const onKerbSide =
      (lateral < 0 && this.kerbLeft[idx] === 1) || (lateral > 0 && this.kerbRight[idx] === 1);
    if (onKerbSide && absLat <= halfW + kerbW) {
      const t = Math.min(1, Math.max(0, (absLat - halfW) / kerbW));
      // Smooth sawtooth-like chamfer profile matching the 3D kerb ribbon
      const ramp = t < 0.72 ? t / 0.72 : 1 - (t - 0.72) / 0.28;
      return TRACK_SURFACE_Y.asphalt + ramp * kerbH;
    }

    // Grass/tarmac verge next to track edge
    if (absLat <= halfW + kerbW + 0.9) {
      return TRACK_SURFACE_Y.verge;
    }

    // Runoff (gravel trap or asphalt runoff)
    return TRACK_SURFACE_Y.gravel;
  }

  /**
   * Evaluates the exact continuous banking angle (radians) directly from TrackDefinition.bankingPoints
   * so banked bowls (like the 21.5° Hyper-Bowl) have zero segment-chord kinks.
   */
  evaluateAnalyticalBank(s: number): number {
    const def = this.def;
    const bps = def.bankingPoints;
    if (!bps || bps.length === 0) return 0;
    const defaultSpan = def.bankingSpan ?? 0.048;
    let b = 0;
    for (let i = 0; i < bps.length; i++) {
      const bp = bps[i];
      const d = wrapDiff(s, bp.s);
      const spanB = bp.span ?? defaultSpan;
      if (d > -spanB && d < spanB) {
        const w = Math.cos((d / spanB) * Math.PI * 0.5);
        b += bp.angle * w * w;
      }
    }
    return b < -0.55 ? -0.55 : b > 0.55 ? 0.55 : b;
  }

  /**
   * Zero-allocation primary analytical ground query:
   * Computes exact curve elevation + banking formula (ribbonLat * sin(bank)) + surface normal,
   * compensated for cos(bank) vertex placement used by trackBuilder.ts.
   * On main asphalt, also takes max(analyticalSplineY, ribbonTriangleY) so neither convex crests
   * nor concave banked bowls can ever sink or tunnel at segment seams.
   */
  queryAnalyticalSurface(
    wx: number,
    wz: number,
    hintS: number,
    out: AnalyticalSurfaceHit
  ): AnalyticalSurfaceHit {
    const n = this.sampleCount;
    const halfW = this.def.width * 0.5;
    const center = this.sampleIndex(hintS);

    // 1. Tight local search around hintS (widens only when far off-spline)
    let bestIdx = center;
    let bestDistSq = Infinity;
    const tightRadius = 12;
    for (let k = -tightRadius; k <= tightRadius; k++) {
      const idx = (center + k + n) % n;
      const dx = wx - this.posX[idx];
      const dz = wz - this.posZ[idx];
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }
    if (bestDistSq > 1600) {
      const searchRadius = Math.max(28, Math.round(n * 0.05));
      for (let k = -searchRadius; k <= searchRadius; k++) {
        const idx = (center + k + n) % n;
        const dx = wx - this.posX[idx];
        const dz = wz - this.posZ[idx];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = idx;
        }
      }
    }
    if (bestDistSq > 6400) {
      for (let i = 0; i < n; i++) {
        const dx = wx - this.posX[i];
        const dz = wz - this.posZ[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }

    // 2. Continuous spline parameter s & exact analytical curve elevation/tangent
    const rdx = wx - this.posX[bestIdx];
    const rdz = wz - this.posZ[bestIdx];
    const along = rdx * this.tanX[bestIdx] + rdz * this.tanZ[bestIdx];
    const tRaw = along / this.stepMeters;
    const i0 = tRaw >= 0 ? bestIdx : (bestIdx - 1 + n) % n;
    const i1 = (i0 + 1) % n;
    const alpha = Math.max(0, Math.min(1, tRaw >= 0 ? tRaw : 1 + tRaw));
    const sExact = this.wrapS((i0 + alpha) / n);

    this.curve.getPointAt(sExact, this._tempPt);
    this.curve.getTangentAt(sExact, this._tempTan).normalize();

    const tx = this._tempTan.x;
    const ty = this._tempTan.y;
    const tz = this._tempTan.z;
    const rawRx = -tz;
    const rawRz = tx;
    const rLen = Math.hypot(rawRx, rawRz) || 1;
    const fnx = rawRx / rLen;
    const fnz = rawRz / rLen;

    const bank = this.evaluateAnalyticalBank(sExact);
    const cosB = Math.cos(bank) || 1;
    const sinB = Math.sin(bank);

    // Banking-compensated lateral offset matching buildSplineRibbon's (norm = flatNorm * cos(bank))
    const flatLat = (wx - this._tempPt.x) * fnx + (wz - this._tempPt.z) * fnz;
    const ribbonLat = flatLat / cosB;

    const off0 = this.getSurfaceOffsetAtIndex(i0, ribbonLat);
    const off1 = this.getSurfaceOffsetAtIndex(i1, ribbonLat);
    const surfOff = off0 + (off1 - off0) * alpha;

    // Exact analytical height: curve Y + ribbonLat * sin(bank) + surface offset
    const splineY = this._tempPt.y + ribbonLat * sinB + surfOff;

    // Exact analytical surface normal via L x T (banked lateral axis x forward tangent)
    const lx = fnx * cosB;
    const ly = sinB;
    const lz = fnz * cosB;
    let snx = ty * lz - tz * ly;
    let sny = tz * lx - tx * lz;
    let snz = tx * ly - ty * lx;
    if (sny < 0) {
      snx = -snx;
      sny = -sny;
      snz = -snz;
    }
    const snLen = Math.hypot(snx, sny, snz) || 1;

    // 3. Linear ribbon chord / barycentric asphalt check (guarantees zero seam sinking on concave bowls/troughs)
    let bestY = splineY;
    const absLat = Math.abs(ribbonLat);
    const kerbW = this.getKerbWidth();
    if (absLat <= halfW + 0.25) {
      const eps = -0.006;
      for (let segOff = -1; segOff <= 1; segOff++) {
        const s0 = (bestIdx + segOff + n) % n;
        const s1 = (s0 + 1) % n;
        const b0 = this.bank[s0];
        const b1 = this.bank[s1];
        const sb0 = Math.sin(b0);
        const sb1 = Math.sin(b1);
        const n0x = this.normX[s0];
        const n0z = this.normZ[s0];
        const n1x = this.normX[s1];
        const n1z = this.normZ[s1];

        const p0x = this.posX[s0];
        const p0y = this.posY[s0] + TRACK_SURFACE_Y.asphalt;
        const p0z = this.posZ[s0];
        const p1x = this.posX[s1];
        const p1y = this.posY[s1] + TRACK_SURFACE_Y.asphalt;
        const p1z = this.posZ[s1];

        const ax = p0x - n0x * halfW;
        const ay = p0y - sb0 * halfW;
        const az = p0z - n0z * halfW;
        const bx = p0x + n0x * halfW;
        const by = p0y + sb0 * halfW;
        const bz = p0z + n0z * halfW;
        const cx = p1x - n1x * halfW;
        const cy = p1y - sb1 * halfW;
        const cz = p1z - n1z * halfW;
        const dx = p1x + n1x * halfW;
        const dy = p1y + sb1 * halfW;
        const dz = p1z + n1z * halfW;

        const den1 = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (den1 > 1e-6 || den1 < -1e-6) {
          const inv1 = 1 / den1;
          const u1 = ((bz - cz) * (wx - cx) + (cx - bx) * (wz - cz)) * inv1;
          const v1 = ((cz - az) * (wx - cx) + (ax - cx) * (wz - cz)) * inv1;
          const w1 = 1 - u1 - v1;
          if (u1 >= eps && v1 >= eps && w1 >= eps) {
            const triY = u1 * ay + v1 * by + w1 * cy;
            if (triY > bestY) bestY = triY;
            break;
          }
        }
        const den2 = (dz - cz) * (bx - cx) + (cx - dx) * (bz - cz);
        if (den2 > 1e-6 || den2 < -1e-6) {
          const inv2 = 1 / den2;
          const u2 = ((dz - cz) * (wx - cx) + (cx - dx) * (wz - cz)) * inv2;
          const v2 = ((cz - bz) * (wx - cx) + (bx - cx) * (wz - cz)) * inv2;
          const w2 = 1 - u2 - v2;
          if (u2 >= eps && v2 >= eps && w2 >= eps) {
            const triY = u2 * by + v2 * dy + w2 * cy;
            if (triY > bestY) bestY = triY;
            break;
          }
        }
      }
    } else {
      // Smoothly match linear ribbon chord outside asphalt too
      const chordY = this.posY[i0] + (this.posY[i1] - this.posY[i0]) * alpha;
      const chordBank = this.bank[i0] + (this.bank[i1] - this.bank[i0]) * alpha;
      const chordSurfY = chordY + Math.sin(chordBank) * ribbonLat + surfOff;
      if (chordSurfY > bestY) bestY = chordSurfY;
    }

    const gradeDelta = Math.abs(this.tanY[i1] - this.tanY[i0]);
    const inPit =
      this.isPitActive[i0] === 1 && Math.abs(ribbonLat - this.pitOffset[i0]) <= 5.2;

    out.y = bestY;
    out.splineY = splineY;
    out.nx = snx / snLen;
    out.ny = sny / snLen;
    out.nz = snz / snLen;
    out.s = sExact;
    out.ribbonLat = ribbonLat;
    out.bank = bank;
    out.nearEdge = !inPit && absLat > halfW - 1.15;
    out.offTrack = !inPit && (absLat > halfW + kerbW + 0.1 || bestDistSq > 1600);
    out.onRampOrCrest = Math.abs(ty) > 0.11 || gradeDelta > 0.012;
    return out;
  }

  /**
   * Exact world Y height of the drivable surface at spline coordinate s and lateral offset.
   * Uses max(analyticalCurveY, linearRibbonY) so wheels sit flush with zero sinking on hills,
   * camelback crests, jump ramps, banked bowls, kerbs, or gravel.
   */
  getSurfaceHeightAt(s: number, lateral: number): number {
    const ws = this.wrapS(s);
    const f = ws * this.sampleCount;
    const i0 = Math.floor(f) % this.sampleCount;
    const i1 = (i0 + 1) % this.sampleCount;
    const a = f - Math.floor(f);

    const off0 = this.getSurfaceOffsetAtIndex(i0, lateral);
    const off1 = this.getSurfaceOffsetAtIndex(i1, lateral);
    const surfOff = off0 + (off1 - off0) * a;

    const chordY = this.posY[i0] + (this.posY[i1] - this.posY[i0]) * a;
    const chordBank = this.bank[i0] + (this.bank[i1] - this.bank[i0]) * a;
    const linearY = chordY + Math.sin(chordBank) * lateral + surfOff;

    this.curve.getPointAt(ws, this._tempPt);
    const exactBank = this.evaluateAnalyticalBank(ws);
    const curveY = this._tempPt.y + Math.sin(exactBank) * lateral + surfOff;

    return curveY > linearY ? curveY : linearY;
  }

  /**
   * Exact world-space height of the visual track ribbon triangles built by trackBuilder.ts.
   * Performs 2D barycentric interpolation on the exact (a, b, c) and (b, d, c) asphalt triangles
   * and smoothly interpolates both s and lateral across kerbs, verge, gravel, and pit lane.
   * Zero allocations — safe for 90 Hz multi-car physics and Web Workers.
   */
  getExactMeshHeightAtWorldXZ(wx: number, wz: number, hintS: number): number {
    const n = this.sampleCount;
    const halfW = this.def.width * 0.5;
    const center = this.sampleIndex(hintS);

    // 1. Tight local search around hintS (widens only if car is far from hintS)
    let bestIdx = center;
    let bestDistSq = Infinity;
    const tightRadius = 12;
    for (let k = -tightRadius; k <= tightRadius; k++) {
      const idx = (center + k + n) % n;
      const dx = wx - this.posX[idx];
      const dz = wz - this.posZ[idx];
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }
    if (bestDistSq > 1600) {
      const searchRadius = Math.max(28, Math.round(n * 0.05));
      for (let k = -searchRadius; k <= searchRadius; k++) {
        const idx = (center + k + n) % n;
        const dx = wx - this.posX[idx];
        const dz = wz - this.posZ[idx];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = idx;
        }
      }
    }
    if (bestDistSq > 6400) {
      for (let i = 0; i < n; i++) {
        const dx = wx - this.posX[i];
        const dz = wz - this.posZ[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }

    // 2. Test exact rendered asphalt ribbon triangles on segments [bestIdx-1, bestIdx, bestIdx+1]
    //    Matches trackBuilder.ts buildSplineRibbon: a=(i,-halfW), b=(i,+halfW), c=(i+1,-halfW), d=(i+1,+halfW)
    //    Indices: (a, b, c) and (b, d, c)
    const eps = -0.004;
    for (let segOff = -1; segOff <= 1; segOff++) {
      const i0 = (bestIdx + segOff + n) % n;
      const i1 = (i0 + 1) % n;

      const b0 = this.bank[i0];
      const b1 = this.bank[i1];
      const sinB0 = Math.sin(b0);
      const sinB1 = Math.sin(b1);

      const nx0 = this.normX[i0];
      const nz0 = this.normZ[i0];
      const nx1 = this.normX[i1];
      const nz1 = this.normZ[i1];

      const p0x = this.posX[i0];
      const p0y = this.posY[i0] + TRACK_SURFACE_Y.asphalt;
      const p0z = this.posZ[i0];
      const p1x = this.posX[i1];
      const p1y = this.posY[i1] + TRACK_SURFACE_Y.asphalt;
      const p1z = this.posZ[i1];

      // Vertex a: (i0, -halfW)
      const ax = p0x - nx0 * halfW;
      const ay = p0y - sinB0 * halfW;
      const az = p0z - nz0 * halfW;
      // Vertex b: (i0, +halfW)
      const bx = p0x + nx0 * halfW;
      const by = p0y + sinB0 * halfW;
      const bz = p0z + nz0 * halfW;
      // Vertex c: (i1, -halfW)
      const cx = p1x - nx1 * halfW;
      const cy = p1y - sinB1 * halfW;
      const cz = p1z - nz1 * halfW;
      // Vertex d: (i1, +halfW)
      const dx = p1x + nx1 * halfW;
      const dy = p1y + sinB1 * halfW;
      const dz = p1z + nz1 * halfW;

      // Triangle 1: (a, b, c)
      const den1 = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (den1 > 1e-6 || den1 < -1e-6) {
        const inv1 = 1 / den1;
        const u1 = ((bz - cz) * (wx - cx) + (cx - bx) * (wz - cz)) * inv1;
        const v1 = ((cz - az) * (wx - cx) + (ax - cx) * (wz - cz)) * inv1;
        const w1 = 1 - u1 - v1;
        if (u1 >= eps && v1 >= eps && w1 >= eps) {
          return u1 * ay + v1 * by + w1 * cy;
        }
      }

      // Triangle 2: (b, d, c)
      const den2 = (dz - cz) * (bx - cx) + (cx - dx) * (bz - cz);
      if (den2 > 1e-6 || den2 < -1e-6) {
        const inv2 = 1 / den2;
        const u2 = ((dz - cz) * (wx - cx) + (cx - dx) * (wz - cz)) * inv2;
        const v2 = ((cz - bz) * (wx - cx) + (bx - cx) * (wz - cz)) * inv2;
        const w2 = 1 - u2 - v2;
        if (u2 >= eps && v2 >= eps && w2 >= eps) {
          return u2 * by + v2 * dy + w2 * cy;
        }
      }
    }

    // 3. Outside main asphalt (kerb / verge / gravel / pit lane):
    //    Project onto exact banked quad segment smoothly interpolating both s and lateral.
    const rdx = wx - this.posX[bestIdx];
    const rdz = wz - this.posZ[bestIdx];
    const along = rdx * this.tanX[bestIdx] + rdz * this.tanZ[bestIdx];
    const tRaw = along / this.stepMeters;
    const i0 = tRaw >= 0 ? bestIdx : (bestIdx - 1 + n) % n;
    const i1 = (i0 + 1) % n;
    const alpha = Math.max(0, Math.min(1, tRaw >= 0 ? tRaw : 1 + tRaw));

    const b0 = this.bank[i0];
    const b1 = this.bank[i1];
    const bank = b0 + (b1 - b0) * alpha;
    const cosB = Math.cos(bank) || 1;

    const cpx = this.posX[i0] + (this.posX[i1] - this.posX[i0]) * alpha;
    const cpy = this.posY[i0] + (this.posY[i1] - this.posY[i0]) * alpha;
    const cpz = this.posZ[i0] + (this.posZ[i1] - this.posZ[i0]) * alpha;

    const fnx = this.flatNormX[i0] + (this.flatNormX[i1] - this.flatNormX[i0]) * alpha;
    const fnz = this.flatNormZ[i0] + (this.flatNormZ[i1] - this.flatNormZ[i0]) * alpha;
    const fnLen = Math.hypot(fnx, fnz) || 1;
    // Invert ribbon lateral scaling (positions use norm = flatNorm * cos(bank))
    const flatLat = ((wx - cpx) * fnx + (wz - cpz) * fnz) / fnLen;
    const ribbonLat = flatLat / cosB;

    const off0 = this.getSurfaceOffsetAtIndex(i0, ribbonLat);
    const off1 = this.getSurfaceOffsetAtIndex(i1, ribbonLat);
    const surfOff = off0 + (off1 - off0) * alpha;
    return cpy + Math.sin(bank) * ribbonLat + surfOff;
  }

  wrapS(s: number): number {
    let r = s % 1;
    if (r < 0) r += 1;
    return r;
  }

  sampleAtS(s: number, out: TrackSample): TrackSample {
    const ws = this.wrapS(s);
    const f = ws * this.sampleCount;
    const i0 = Math.floor(f) % this.sampleCount;
    const i1 = (i0 + 1) % this.sampleCount;
    const a = f - Math.floor(f);

    out.x = this.posX[i0] + (this.posX[i1] - this.posX[i0]) * a;
    out.y = this.posY[i0] + (this.posY[i1] - this.posY[i0]) * a;
    out.z = this.posZ[i0] + (this.posZ[i1] - this.posZ[i0]) * a;

    const tx = this.tanX[i0] + (this.tanX[i1] - this.tanX[i0]) * a;
    const ty = this.tanY[i0] + (this.tanY[i1] - this.tanY[i0]) * a;
    const tz = this.tanZ[i0] + (this.tanZ[i1] - this.tanZ[i0]) * a;
    const tl = Math.hypot(tx, ty, tz) || 1;
    out.tx = tx / tl;
    out.ty = ty / tl;
    out.tz = tz / tl;

    out.curvature = this.curvature[i0] + (this.curvature[i1] - this.curvature[i0]) * a;
    out.bank = this.bank[i0] + (this.bank[i1] - this.bank[i0]) * a;

    const nx = -out.tz;
    const nz = out.tx;
    const nl = Math.hypot(nx, nz) || 1;
    const cosB = Math.cos(out.bank);
    out.nx = (nx / nl) * cosB;
    out.ny = Math.sin(out.bank);
    out.nz = (nz / nl) * cosB;

    out.width = this.def.width;
    out.s = ws;
    out.dist = ws * this.totalLength;
    return out;
  }

  sampleIndex(s: number): number {
    return Math.floor(this.wrapS(s) * this.sampleCount) % this.sampleCount;
  }

  findClosest(
    x: number,
    z: number,
    hintS: number,
    out: { s: number; lateral: number; idx: number; distSq: number }
  ): void {
    const n = this.sampleCount;
    const center = this.sampleIndex(hintS);
    let bestIdx = center;
    let bestDistSq = Infinity;

    const searchRadius = Math.max(28, Math.round(n * 0.04));
    for (let k = -searchRadius; k <= searchRadius; k++) {
      const idx = (center + k + n) % n;
      const dx = x - this.posX[idx];
      const dz = z - this.posZ[idx];
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }
    if (bestDistSq > 1600) {
      for (let i = 0; i < n; i++) {
        const dx = x - this.posX[i];
        const dz = z - this.posZ[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }
    const dx = x - this.posX[bestIdx];
    const dz = z - this.posZ[bestIdx];
    const along = dx * this.tanX[bestIdx] + dz * this.tanZ[bestIdx];
    const s = this.wrapS((bestIdx + along / this.stepMeters) / n);
    const lateral = dx * this.flatNormX[bestIdx] + dz * this.flatNormZ[bestIdx];
    out.s = s;
    out.lateral = lateral;
    out.idx = bestIdx;
    out.distSq = bestDistSq;
  }


  getGridConfig(): {
    startOffsetM: number;
    slotSpacingM: number;
    lateralOffsetM: number;
    poleSide: -1 | 1;
  } {
    const g = this.def.grid;
    const defaultLat = Math.max(1.8, Math.min(3.1, this.def.width * 0.168));
    return {
      startOffsetM: g?.startOffsetM ?? 10.0,
      slotSpacingM: g?.slotSpacingM ?? 7.2,
      lateralOffsetM: g?.lateralOffsetM ?? defaultLat,
      poleSide: g?.poleSide ?? -1,
    };
  }

  /**
   * Computes exact standing grid pose (world XYZ, yaw, spline s, lateral offset)
   * directly from the track file's grid configuration so rendered grid boxes and
   * spawned cars always align 1-for-1 across every circuit.
   */
  getGridSlotPose(
    gridIdx: number,
    outSample?: TrackSample
  ): {
    s: number;
    lateral: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    bank: number;
  } {
    const cfg = this.getGridConfig();
    const slotDist = cfg.startOffsetM + gridIdx * cfg.slotSpacingM;
    const gs = this.wrapS(1 - slotDist / this.totalLength);
    const sample = outSample ?? {
      x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, nx: 1, ny: 0, nz: 0,
      curvature: 0, bank: 0, width: this.def.width, s: gs, dist: 0,
    };
    this.sampleAtS(gs, sample);
    const side = gridIdx % 2 === 0 ? cfg.poleSide : (-cfg.poleSide as -1 | 1);
    const maxSafeLat = Math.max(1.5, this.def.width * 0.5 - 1.55);
    const lat = side * Math.min(cfg.lateralOffsetM, maxSafeLat);
    return {
      s: gs,
      lateral: lat,
      x: sample.x + sample.nx * lat,
      y: this.getSurfaceHeightAt(gs, lat),
      z: sample.z + sample.nz * lat,
      yaw: Math.atan2(sample.tx, sample.tz),
      bank: sample.bank,
    };
  }

  /**
   * Initializes dynamic racing-line rubber grip and surface wetness across spline samples.
   */
  initEvolution(preset: 'clear' | 'sunny' | 'golden' | 'overcast' | 'night' | 'rain', preRubbered: boolean): void {
    const startGrip = preRubbered ? 0.35 : 0.0;
    const startWet = preset === 'rain' ? 0.85 : preset === 'overcast' ? 0.45 : 0.0;
    this.rubberGrip.fill(startGrip);
    this.lineWetness.fill(startWet);
  }

  /**
   * Steps dynamic track evolution at 10 Hz (called every 9 physics ticks with dt ≈ 0.1s).
   * Cars on the racing line deposit rubber and displace water with 20% neighbor diffusion.
   */
  stepEvolution(
    cars: ReadonlyArray<{ lateral: number; trackIdx: number }>,
    isRain: boolean,
    dt: number
  ): void {
    const n = this.sampleCount;
    const halfW = this.def.width * 0.5;
    const lineHalf = halfW * 0.58;
    const rg = this.rubberGrip;
    const lw = this.lineWetness;

    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (Math.abs(c.lateral) <= lineHalf) {
        const idx = ((c.trackIdx % n) + n) % n;
        const prev = idx === 0 ? n - 1 : idx - 1;
        const next = idx === n - 1 ? 0 : idx + 1;

        const gAdd = 0.0018;
        const gNext = rg[idx] + gAdd;
        rg[idx] = gNext > 1 ? 1 : gNext;
        const gDiff = gAdd * 0.2;
        rg[prev] = rg[prev] + gDiff > 1 ? 1 : rg[prev] + gDiff;
        rg[next] = rg[next] + gDiff > 1 ? 1 : rg[next] + gDiff;

        const wSub = 0.012;
        const wCur = lw[idx] - wSub;
        lw[idx] = wCur < 0 ? 0 : wCur;
        const wDiff = wSub * 0.2;
        lw[prev] = lw[prev] - wDiff < 0 ? 0 : lw[prev] - wDiff;
        lw[next] = lw[next] - wDiff < 0 ? 0 : lw[next] - wDiff;
      }
    }

    if (isRain) {
      const wetUp = 0.018 * dt;
      const gripWash = 0.008 * dt;
      for (let i = 0; i < n; i++) {
        const nw = lw[i] + wetUp;
        lw[i] = nw > 1 ? 1 : nw;
        const ng = rg[i] - gripWash;
        rg[i] = ng < 0 ? 0 : ng;
      }
    } else {
      const evap = 0.004 * dt;
      for (let i = 0; i < n; i++) {
        const cur = lw[i];
        if (cur > 0) {
          lw[i] = cur > evap ? cur - evap : 0;
        }
      }
    }
  }
}

export function inWrapRange(s: number, start: number, end: number): boolean {
  if (start <= end) return s >= start && s <= end;
  return s >= start || s <= end;
}

export function forwardWrapDist(from: number, to: number): number {
  let d = to - from;
  if (d < 0) d += 1;
  return d;
}

export function wrapDiff(a: number, b: number): number {
  let d = a - b;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}
