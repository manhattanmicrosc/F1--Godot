import * as THREE from 'three';

/**
 * Zero-allocation 3D titanium plank spark streaks rendered in a single
 * additive LineSegments draw call with gravity, ground bounce, drag,
 * and hot white -> gold -> orange fade matching the canvas spark reference.
 */
export class SparkStreakPool {
  readonly lines: THREE.LineSegments;
  private readonly maxSparks: number;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly groundY: Float32Array;
  private readonly life: Float32Array;
  private readonly decay: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly posArr: Float32Array;
  private readonly colArr: Float32Array;
  private writeIdx = 0;
  private activeCount = 0;

  constructor(maxSparks = 180) {
    this.maxSparks = maxSparks;
    this.px = new Float32Array(maxSparks);
    this.py = new Float32Array(maxSparks);
    this.pz = new Float32Array(maxSparks);
    this.vx = new Float32Array(maxSparks);
    this.vy = new Float32Array(maxSparks);
    this.vz = new Float32Array(maxSparks);
    this.groundY = new Float32Array(maxSparks);
    this.life = new Float32Array(maxSparks);
    this.decay = new Float32Array(maxSparks);

    this.posArr = new Float32Array(maxSparks * 6);
    this.colArr = new Float32Array(maxSparks * 6);
    this.posAttr = new THREE.BufferAttribute(this.posArr, 3);
    this.colAttr = new THREE.BufferAttribute(this.colArr, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    geo.setDrawRange(0, 0);

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.lines = new THREE.LineSegments(geo, mat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 4;
  }

  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    ttl = 0.28,
    groundY = y - 0.08
  ): void {
    const i = this.writeIdx;
    this.writeIdx = (i + 1) % this.maxSparks;
    if (this.life[i] <= 0) {
      this.activeCount++;
    }
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.groundY[i] = groundY;
    this.life[i] = 1.0;
    this.decay[i] = 1.0 / Math.max(0.08, ttl);
  }

  step(dt: number): void {
    if (this.activeCount <= 0) {
      if (this.lines.geometry.drawRange.count !== 0) {
        this.lines.geometry.setDrawRange(0, 0);
      }
      return;
    }

    const drag = Math.pow(0.985, dt * 60);
    const gravity = 14.5;
    const streakScale = 0.048;
    let outIdx = 0;
    let alive = 0;

    for (let i = 0; i < this.maxSparks; i++) {
      let l = this.life[i];
      if (l <= 0) continue;

      let x = this.px[i];
      let y = this.py[i];
      let z = this.pz[i];
      let vx = this.vx[i];
      let vy = this.vy[i];
      let vz = this.vz[i];

      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      vy -= gravity * dt;
      vx *= drag;
      vz *= drag;
      l -= this.decay[i] * dt;

      const gy = this.groundY[i];
      if (y <= gy) {
        y = gy;
        vy = Math.abs(vy) * 0.45;
        vx *= 0.9;
        vz *= 0.9;
      }

      this.life[i] = l;
      if (l <= 0) continue;

      this.px[i] = x;
      this.py[i] = y;
      this.pz[i] = z;
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.vz[i] = vz;

      const pO = outIdx * 6;
      // Head at current spark position
      this.posArr[pO] = x;
      this.posArr[pO + 1] = y;
      this.posArr[pO + 2] = z;
      // Tail stretched opposite velocity vector
      this.posArr[pO + 3] = x - vx * streakScale;
      this.posArr[pO + 4] = y - vy * streakScale;
      this.posArr[pO + 5] = z - vz * streakScale;

      // Exact reference color curve: rgba(255, 160 + life*95, life*180, life)
      const r = l;
      const g = ((160 + l * 95) / 255) * l;
      const b = ((l * 180) / 255) * l;
      this.colArr[pO] = r;
      this.colArr[pO + 1] = g;
      this.colArr[pO + 2] = b;
      this.colArr[pO + 3] = r * 0.45;
      this.colArr[pO + 4] = g * 0.25;
      this.colArr[pO + 5] = 0;

      outIdx++;
      alive++;
    }

    this.activeCount = alive;
    this.lines.geometry.setDrawRange(0, outIdx * 2);
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.activeCount = 0;
    this.writeIdx = 0;
    this.lines.geometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.lines.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}
