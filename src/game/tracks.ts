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
          const spanB = 0.05;
          if (Math.abs(d) < spanB) {
            const w = Math.cos((d / spanB) * Math.PI * 0.5);
            b += bp.angle * w * w;
          }
        }
      }
      this.bank[i] = b;

      const rx = -this._tempTan.z;
      const rz = this._tempTan.x;
      const rLen = Math.hypot(rx, rz) || 1;
      const fx = rx / rLen;
      const fz = rz / rLen;
      this.flatNormX[i] = fx;
      this.flatNormZ[i] = fz;

      const cosB = Math.cos(b);
      this.normX[i] = fx * cosB;
      this.normY[i] = Math.sin(b);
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

      if (c > 0.0052) {
        this.kerbLeft[i] = 1;
      } else if (c < -0.0052) {
        this.kerbRight[i] = 1;
      }

      const prevC = rawCurv[(i - Math.round(n * 0.014) + n) % n];
      const nextC = rawCurv[(i + Math.round(n * 0.012)) % n];
      if (prevC > 0.0072 && Math.abs(c) < 0.0052) this.kerbRight[i] = 1;
      if (prevC < -0.0072 && Math.abs(c) < 0.0052) this.kerbLeft[i] = 1;
      if (nextC > 0.0085 && Math.abs(c) < 0.0045) this.kerbRight[i] = 1;
      if (nextC < -0.0085 && Math.abs(c) < 0.0045) this.kerbLeft[i] = 1;
    }

    const pitHalfSep = def.width * 0.5 + 8.5;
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

    const maxStraightMs = 106.5;
    for (let i = 0; i < n; i++) {
      const absC = Math.abs(this.curvature[i]);
      if (absC < 0.00102) {
        this.aiSpeedProfile[i] = maxStraightMs;
      } else {
        const bankAssist = Math.abs(Math.sin(this.bank[i])) * 5.2;
        let vEst = 66;
        for (let iter = 0; iter < 5; iter++) {
          const latG = 2.95 + bankAssist + Math.min(3.95, (vEst / 74) * 3.95);
          vEst = Math.sqrt((latG * 9.81) / absC);
        }
        this.aiSpeedProfile[i] = Math.min(maxStraightMs, Math.max(27, vEst));
      }
    }

    const ds = this.stepMeters;
    const baseBrakeDecel = 46.5;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const next = (i + 1) % n;
        const vNext = this.aiSpeedProfile[next];
        const slopeDecel = baseBrakeDecel + this.tanY[i] * 9.81;
        const vAllow = Math.sqrt(Math.max(140, vNext * vNext + 2 * slopeDecel * ds));
        if (vAllow < this.aiSpeedProfile[i]) this.aiSpeedProfile[i] = vAllow;
      }
    }

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const prev = (i - 1 + n) % n;
        const vPrev = this.aiSpeedProfile[prev];
        const slopeAccel = Math.max(6.4, 22.6 - (vPrev / 106.5) * 13.4 - this.tanY[i] * 9.81);
        const vAccel = Math.sqrt(vPrev * vPrev + 2 * slopeAccel * ds);
        if (vAccel < this.aiSpeedProfile[i]) this.aiSpeedProfile[i] = vAccel;
      }
    }

    const lineRaw = new Float32Array(n);
    const maxOff = def.width * 0.38;
    const lookSamples = Math.round(n * 0.02);
    for (let i = 0; i < n; i++) {
      const cHere = this.curvature[i];
      const cAhead = this.curvature[(i + lookSamples) % n];
      if (Math.abs(cHere) > 0.0036) {
        lineRaw[i] = -Math.sign(cHere) * Math.min(maxOff, Math.abs(cHere) * 345);
      } else if (Math.abs(cAhead) > 0.0056) {
        lineRaw[i] = Math.sign(cAhead) * maxOff * 0.78;
      } else {
        lineRaw[i] = 0;
      }
    }

    for (let i = 0; i < n; i++) {
      let sum = 0;
      let wSum = 0;
      for (let k = -7; k <= 7; k++) {
        const w = 8 - Math.abs(k);
        sum += lineRaw[(i + k + n) % n] * w;
        wSum += w;
      }
      this.aiLineOffset[i] = sum / wSum;
    }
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
getGroundHeightNear(x: number, z: number, hintS: number): number {
const res = { s: hintS, lateral: 0, idx: 0, distSq: 0 };
this.findClosest(x, z, hintS, res);
return this.posY[res.idx] + Math.sin(this.bank[res.idx]) * res.lateral;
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
/* -------------------------------------------------------------------------- /
/  Compatibility stubs (both Proving Ground tunnels disabled)                /
/ -------------------------------------------------------------------------- */
export const PROVING_TUNNEL = {
startS: -1,
endS: -1,
flatHalf: 4.5,
wallRadius: 6.2,
wallThickness: 1.4,
wallArcLen: Math.PI * 6.2,
fullPerimeterHalf: 9.0 + Math.PI * 6.2,
halfWidth: 10.7,
height: 12.4,
};
export interface TunnelProfileSample {
lat: number;
y: number;
bank: number;
nx: number;
ny: number;
}
export function isInProvingTunnel(_trackId: string, _s: number): boolean {
return false;
}
export function sampleTunnelProfile(arcU: number, out: TunnelProfileSample): void {
out.lat = arcU;
out.y = 0;
out.bank = 0;
out.nx = 0;
out.ny = 1;
}
export const WIND_TUNNEL = {
startS: -1,
boxStartS: -1,
boxEndS: -1,
endS: -1,
side: 1 as -1 | 1,
centerLat: 26.0,
bayHalfWidth: 8.5,
chamberHeight: 8.2,
laneHalfWidth: 5.5,
};
export function isInWindTunnelRegion(_trackId: string, _s: number): boolean {
return false;
}
export function isInWindTunnelChamber(_trackId: string, _s: number, _lateral: number): boolean {
return false;
}
export function windTunnelLaneOffset(_s: number): number {
return 11.5;
}
