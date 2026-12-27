/**
 * Generic zero-GC Object Pool and TypedArray particle ring buffer.
 * Keeps frame pacing smooth at high speeds by recycling allocations.
 */

export class ObjectPool<T> {
  private readonly items: T[];
  private cursor = 0;

  constructor(size: number, factory: () => T) {
    this.items = new Array<T>(size);
    for (let i = 0; i < size; i++) {
      this.items[i] = factory();
    }
  }

  get capacity(): number {
    return this.items.length;
  }

  acquire(): T {
    const item = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    return item;
  }

  getAt(index: number): T {
    return this.items[index % this.items.length];
  }
}

/**
 * TypedArray-backed ring buffer using Float32Array attributes and Uint16Array
 * free-list/index tracking for zero-allocation particle recycling (smoke, spray, sparks).
 */
export class TypedParticleRing {
  readonly count: number;
  readonly pos: Float32Array;
  readonly col: Float32Array;
  readonly vel: Float32Array;
  readonly life: Float32Array;
  readonly activeIndices: Uint16Array;
  activeCount = 0;
  private cursor = 0;

  constructor(count: number) {
    this.count = Math.min(65535, Math.max(1, count));
    this.pos = new Float32Array(this.count * 3);
    this.col = new Float32Array(this.count * 3);
    this.vel = new Float32Array(this.count * 3);
    this.life = new Float32Array(this.count);
    this.activeIndices = new Uint16Array(this.count);
    for (let i = 0; i < this.count; i++) {
      this.pos[i * 3 + 1] = -999;
    }
  }

  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    ttl: number
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    const o = i * 3;
    const wasDead = this.life[i] <= 0;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.vel[o] = vx;
    this.vel[o + 1] = vy;
    this.vel[o + 2] = vz;
    this.col[o] = r;
    this.col[o + 1] = g;
    this.col[o + 2] = b;
    this.life[i] = ttl;
    if (wasDead && this.activeCount < this.count) {
      this.activeIndices[this.activeCount++] = i;
    }
  }

  step(dt: number, gravity: number): boolean {
    if (this.activeCount === 0) return false;
    let write = 0;
    for (let k = 0; k < this.activeCount; k++) {
      const i = this.activeIndices[k];
      const nextLife = this.life[i] - dt;
      const o = i * 3;
      if (nextLife <= 0) {
        this.life[i] = 0;
        this.pos[o + 1] = -999;
        continue;
      }
      this.life[i] = nextLife;
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] += this.vel[o + 1] * dt;
      this.pos[o + 2] += this.vel[o + 2] * dt;
      this.vel[o + 1] += gravity * dt;
      const drag = Math.max(0, 1 - dt * 1.4);
      this.vel[o] *= drag;
      this.vel[o + 2] *= drag;
      this.activeIndices[write++] = i;
    }
    this.activeCount = write;
    return true;
  }

  clear(): void {
    this.life.fill(0);
    this.activeCount = 0;
    this.cursor = 0;
    for (let i = 0; i < this.count; i++) {
      this.pos[i * 3 + 1] = -999;
    }
  }
}
