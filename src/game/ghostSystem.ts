import * as THREE from 'three';
import { computeIntegritySeal, verifyIntegritySeal } from './antiCheat';
import { buildF1Car, F1CarRig, SharedCarAssets } from './carBuilder';
import type { DriverInfo, TeamInfo, TireCompound } from './types';

const SAMPLE_INTERVAL_SEC = 0.1;
const FLOATS_PER_SAMPLE = 8; // t, x, y, z, yaw, pitch, roll, steerAngle
const MAX_SAMPLES = 4000; // up to 400s lap (handles Nordschleife easily)
const GHOST_STORAGE_PREFIX = 'redline_gp_ghost_v1_';

interface GhostRecord {
  trackId: string;
  lapMs: number;
  samples: number[];
  sig: string;
}

export interface GhostSamplePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  steerAngle: number;
}

/**
 * Lazy-loaded Time Trial & Ghost Car controller.
 * Only imported and instantiated when the player selects Time Trial mode.
 */
export class GhostCarSystem {
  private trackId = '';
  private bestLapMs = 0;
  private bestData: Float32Array | null = null;
  private bestCount = 0;

  private recBuf = new Float32Array(MAX_SAMPLES * FLOATS_PER_SAMPLE);
  private recCount = 0;
  private recAccum = 0;
  private lastSampleTime = -1;

  private ghostRig: F1CarRig | null = null;
  private ghostMaterials: THREE.Material[] = [];
  private wheelSpin = 0;

  public loadForTrack(trackId: string): boolean {
    this.trackId = trackId;
    this.bestLapMs = 0;
    this.bestData = null;
    this.bestCount = 0;
    this.resetRecording();
    try {
      const raw = window.localStorage.getItem(GHOST_STORAGE_PREFIX + trackId);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as Partial<GhostRecord>;
      if (
        !parsed ||
        parsed.trackId !== trackId ||
        typeof parsed.lapMs !== 'number' ||
        parsed.lapMs <= 0 ||
        !Array.isArray(parsed.samples) ||
        parsed.samples.length < FLOATS_PER_SAMPLE * 2
      ) {
        return false;
      }
      const payload = `${parsed.trackId}|${Math.round(parsed.lapMs)}|${parsed.samples.length}`;
      if (!verifyIntegritySeal(payload, parsed.sig)) return false;

      const arr = new Float32Array(parsed.samples.length);
      for (let i = 0; i < parsed.samples.length; i++) {
        arr[i] = Number.isFinite(parsed.samples[i]) ? parsed.samples[i] : 0;
      }
      this.bestLapMs = parsed.lapMs;
      this.bestData = arr;
      this.bestCount = Math.floor(arr.length / FLOATS_PER_SAMPLE);
      return true;
    } catch {
      return false;
    }
  }

  public hasGhost(): boolean {
    return this.bestData !== null && this.bestCount >= 2;
  }

  public getBestLapMs(): number {
    return this.bestLapMs;
  }

  public resetRecording(): void {
    this.recCount = 0;
    this.recAccum = 0;
    this.lastSampleTime = -1;
  }

  public attachGhostMesh(
    scene: THREE.Scene,
    team: TeamInfo,
    driver: DriverInfo,
    tire: TireCompound,
    sharedAssets: SharedCarAssets
  ): void {
    this.detachGhostMesh(scene);
    const rig = buildF1Car(
      team,
      driver,
      tire,
      sharedAssets,
      false,
      false,
      'ai',
      false,
      false
    );
    const ghostHoloMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uBaseColor: { value: new THREE.Color(0x0ea5e9) },
        uRimColor: { value: new THREE.Color(0x7dd3fc) },
        uTime: { value: 0 },
        uOpacity: { value: 0.42 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying float vWorldY;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          vWorldY = (modelMatrix * vec4(position, 1.0)).y;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uBaseColor;
        uniform vec3 uRimColor;
        uniform float uTime;
        uniform float uOpacity;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying float vWorldY;
        void main() {
          float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float fresnel = pow(1.0 - ndotv, 2.2);
          float scan = 0.88 + 0.12 * sin(vWorldY * 32.0 - uTime * 5.0);
          vec3 col = mix(uBaseColor, uRimColor, fresnel * 0.88) * scan;
          float alpha = clamp((0.14 + fresnel * 0.58) * uOpacity * 1.45, 0.08, 0.68);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const ghostEdgeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.ghostMaterials.push(ghostHoloMat, ghostEdgeMat);

    rig.root.userData.rb22GhostMaterial = ghostHoloMat;
    rig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.renderOrder = 3;
        if (obj.geometry === sharedAssets.shadowGeo) {
          obj.material = ghostEdgeMat;
          obj.visible = false;
        } else {
          obj.material = ghostHoloMat;
        }
      }
    });
    rig.root.visible = this.hasGhost();
    scene.add(rig.root);
    this.ghostRig = rig;
  }

  public detachGhostMesh(scene: THREE.Scene): void {
    if (this.ghostRig) {
      scene.remove(this.ghostRig.root);
      this.ghostRig.dispose();
      this.ghostRig = null;
    }
    for (const m of this.ghostMaterials) m.dispose();
    this.ghostMaterials = [];
  }

  public recordStep(
    lapTimeSec: number,
    dt: number,
    pose: Omit<GhostSamplePose, ''>
  ): void {
    if (lapTimeSec < 0) return;
    // Detect fresh lap start
    if (this.lastSampleTime >= 0 && lapTimeSec + 0.5 < this.lastSampleTime) {
      this.resetRecording();
    }
    this.recAccum += dt;
    if (this.recCount > 0 && this.recAccum < SAMPLE_INTERVAL_SEC) {
      this.lastSampleTime = lapTimeSec;
      return;
    }
    this.recAccum = 0;
    this.lastSampleTime = lapTimeSec;
    if (this.recCount >= MAX_SAMPLES) return;

    const base = this.recCount * FLOATS_PER_SAMPLE;
    this.recBuf[base] = lapTimeSec;
    this.recBuf[base + 1] = pose.x;
    this.recBuf[base + 2] = pose.y;
    this.recBuf[base + 3] = pose.z;
    this.recBuf[base + 4] = pose.yaw;
    this.recBuf[base + 5] = pose.pitch;
    this.recBuf[base + 6] = pose.roll;
    this.recBuf[base + 7] = pose.steerAngle;
    this.recCount++;
  }

  public commitLapIfBest(lapMs: number, isValidCheckpointLap: boolean): boolean {
    if (!isValidCheckpointLap || lapMs <= 0 || this.recCount < 5) {
      this.resetRecording();
      return false;
    }
    const isNewBest = !this.hasGhost() || lapMs < this.bestLapMs;
    if (!isNewBest) {
      this.resetRecording();
      return false;
    }

    const len = this.recCount * FLOATS_PER_SAMPLE;
    const saved = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      // Quantize to 3 decimals for compact localStorage footprint
      saved[i] = Math.round(this.recBuf[i] * 1000) / 1000;
    }
    this.bestLapMs = lapMs;
    this.bestData = saved;
    this.bestCount = this.recCount;
    this.resetRecording();

    try {
      const samplesArr = Array.from(saved);
      const payload = `${this.trackId}|${Math.round(lapMs)}|${samplesArr.length}`;
      const record: GhostRecord = {
        trackId: this.trackId,
        lapMs,
        samples: samplesArr,
        sig: computeIntegritySeal(payload),
      };
      window.localStorage.setItem(
        GHOST_STORAGE_PREFIX + this.trackId,
        JSON.stringify(record)
      );
    } catch {
      // Quota or privacy-mode fallback: keep in-memory ghost for this session
    }
    return true;
  }

  public updatePlayback(lapTimeSec: number, dt: number): number | null {
    if (!this.ghostRig) return null;
    if (!this.bestData || this.bestCount < 2) {
      this.ghostRig.root.visible = false;
      return null;
    }

    const data = this.bestData;
    const maxIdx = this.bestCount - 1;
    const totalSec = data[maxIdx * FLOATS_PER_SAMPLE];
    const t = Math.max(0, Math.min(totalSec, lapTimeSec));

    let hi = 1;
    const approx = Math.min(maxIdx, Math.max(1, Math.floor(t / SAMPLE_INTERVAL_SEC)));
    hi = approx;
    while (hi < maxIdx && data[hi * FLOATS_PER_SAMPLE] < t) hi++;
    while (hi > 1 && data[(hi - 1) * FLOATS_PER_SAMPLE] > t) hi--;
    const lo = hi - 1;

    const b0 = lo * FLOATS_PER_SAMPLE;
    const b1 = hi * FLOATS_PER_SAMPLE;
    const bPrev = Math.max(0, lo - 1) * FLOATS_PER_SAMPLE;
    const bNext = Math.min(maxIdx, hi + 1) * FLOATS_PER_SAMPLE;
    const t0 = data[b0];
    const t1 = data[b1];
    const alpha = t1 > t0 ? Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : 0;

    // Smooth Catmull-Rom cubic interpolation for fluid corner arcs with zero linear popping
    const catmull = (p0: number, p1: number, p2: number, p3: number, u: number): number => {
      const u2 = u * u;
      const u3 = u2 * u;
      return (
        0.5 *
        (2 * p1 +
          (-p0 + p2) * u +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
          (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
      );
    };

    const x = catmull(data[bPrev + 1], data[b0 + 1], data[b1 + 1], data[bNext + 1], alpha);
    const y = catmull(data[bPrev + 2], data[b0 + 2], data[b1 + 2], data[bNext + 2], alpha);
    const z = catmull(data[bPrev + 3], data[b0 + 3], data[b1 + 3], data[bNext + 3], alpha);
    let dyaw = data[b1 + 4] - data[b0 + 4];
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const yaw = data[b0 + 4] + dyaw * alpha;
    const pitch = data[b0 + 5] + (data[b1 + 5] - data[b0 + 5]) * alpha;
    const roll = data[b0 + 6] + (data[b1 + 6] - data[b0 + 6]) * alpha;
    const steer = data[b0 + 7] + (data[b1 + 7] - data[b0 + 7]) * alpha;

    const holoMat = this.ghostMaterials[0];
    if (holoMat instanceof THREE.ShaderMaterial) {
      holoMat.uniforms.uTime.value += dt;
    }

    const speedEst = Math.hypot(data[b1 + 1] - data[b0 + 1], data[b1 + 3] - data[b0 + 3]) / Math.max(0.01, t1 - t0);
    this.wheelSpin += (speedEst / 0.36) * dt;

    this.ghostRig.root.visible = true;
    this.ghostRig.root.position.set(x, y, z);
    this.ghostRig.root.rotation.set(0, yaw, roll);
    this.ghostRig.updateVisuals(steer, this.wheelSpin, pitch, 0, false, 0, false, 1, speedEst * 3.6, 0.5, false, dt);

    // Return signed delta in ms (negative = player ahead of ghost reference pace along lap)
    if (this.recCount < 2 || lapTimeSec < 1.0) return null;
    const pBase = (this.recCount - 1) * FLOATS_PER_SAMPLE;
    const px = this.recBuf[pBase + 1];
    const pz = this.recBuf[pBase + 3];
    const dist = Math.hypot(px - x, pz - z);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const along = (px - x) * fx + (pz - z) * fz;
    const refSpeed = Math.max(15, speedEst);
    const deltaSec = -Math.max(-9.9, Math.min(9.9, (along / refSpeed)));
    if (dist > 220) return null;
    return Math.round(deltaSec * 1000);
  }

  public dispose(scene: THREE.Scene): void {
    this.detachGhostMesh(scene);
    this.bestData = null;
    this.bestCount = 0;
  }
}
