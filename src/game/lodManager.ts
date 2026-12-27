/**
 * Distance-based Level-of-Detail (LOD) manager with hysteresis to prevent popping
 * and keep memory/draw cost bounded across large circuits.
 */

export type LODTier = 'high' | 'mid' | 'low' | 'hidden';

export interface LODThresholds {
  readonly midDist: number;
  readonly lowDist: number;
  readonly cullDist: number;
  readonly hysteresis: number;
}

const DEFAULT_CAR_THRESHOLDS: Readonly<LODThresholds> = Object.freeze({
  midDist: 55,
  lowDist: 130,
  cullDist: 650,
  hysteresis: 10,
});

const DEFAULT_SCENERY_THRESHOLDS: Readonly<LODThresholds> = Object.freeze({
  midDist: 160,
  lowDist: 380,
  cullDist: 1400,
  hysteresis: 20,
});

export class LODManager {
  readonly thresholds: LODThresholds;
  private tierCache = new Uint8Array(0);

  constructor(thresholds: LODThresholds = DEFAULT_CAR_THRESHOLDS) {
    this.thresholds = thresholds;
  }

  static forScenery(): LODManager {
    return new LODManager(DEFAULT_SCENERY_THRESHOLDS);
  }

  private ensureSize(count: number): void {
    if (this.tierCache.length < count) {
      this.tierCache = new Uint8Array(count);
    }
  }

  /**
   * Resolves LOD tier index (0=high, 1=mid, 2=low, 3=hidden) using squared distance
   * with hysteresis so objects hovering near a threshold never flicker.
   */
  resolveTier(index: number, distSq: number): LODTier {
    this.ensureSize(index + 1);
    const prev = this.tierCache[index];
    const t = this.thresholds;
    const h = t.hysteresis;

    const midIn = (t.midDist + (prev <= 0 ? h : -h)) ** 2;
    const lowIn = (t.lowDist + (prev <= 1 ? h : -h)) ** 2;
    const cullIn = (t.cullDist + (prev <= 2 ? h : -h)) ** 2;

    let next = 0;
    if (distSq > cullIn) next = 3;
    else if (distSq > lowIn) next = 2;
    else if (distSq > midIn) next = 1;

    this.tierCache[index] = next;
    return next === 0 ? 'high' : next === 1 ? 'mid' : next === 2 ? 'low' : 'hidden';
  }

  getUpdateStride(tier: LODTier): number {
    if (tier === 'high') return 1;
    if (tier === 'mid') return 1;
    if (tier === 'low') return 2;
    return 4;
  }

  reset(): void {
    this.tierCache.fill(0);
  }
}
