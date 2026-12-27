import type { F1CarRig } from './carBuilder';

export interface LabDamageZones {
  fl: number;
  fr: number;
  rear: number;
  nose: number;
}

export interface LabDamageSnapshot {
  pct: number;
  zones: LabDamageZones;
}

/**
 * Lazy-loaded visual car damage controller used EXCLUSIVELY in Lab / Proving Ground mode.
 * Applies bent/tilted/detached wing endplates, wing flaps, and nose scuffs on real impacts
 * without allocating anything during Race, Campaign, Time Trial, or Multiplayer modes.
 */
export class LabDamageSystem {
  private zones: LabDamageZones = { fl: 0, fr: 0, rear: 0, nose: 0 };

  public reset(rig: F1CarRig | null): void {
    this.zones = { fl: 0, fr: 0, rear: 0, nose: 0 };
    if (rig?.damageParts) {
      for (const part of rig.damageParts.list) {
        part.mesh.visible = true;
        part.mesh.position.copy(part.basePos);
        part.mesh.rotation.copy(part.baseRot);
      }
    }
  }

  public applyImpact(
    rig: F1CarRig | null,
    impactStrength: number,
    localHitX = 0,
    localHitZ = 1
  ): boolean {
    if (!Number.isFinite(impactStrength) || impactStrength < 0.14) return false;
    const mag = Math.min(0.65, (impactStrength - 0.10) * 0.72);

    if (localHitZ >= 0) {
      // Front-end impact
      this.zones.nose = Math.min(1, this.zones.nose + mag * 0.9);
      if (localHitX <= 0.12) this.zones.fl = Math.min(1, this.zones.fl + mag * 1.15);
      if (localHitX >= -0.12) this.zones.fr = Math.min(1, this.zones.fr + mag * 1.15);
    } else {
      // Rear-end impact
      this.zones.rear = Math.min(1, this.zones.rear + mag * 1.1);
    }

    this.applyToRig(rig);
    return true;
  }

  public applyToRig(rig: F1CarRig | null): void {
    const dp = rig?.damageParts;
    if (!dp) return;

    const { fl, fr, rear, nose } = this.zones;

    // Front-left endplate bends outward/downward and detaches at severe damage
    if (dp.fwEndplateL) {
      const p = dp.fwEndplateL;
      p.mesh.visible = fl < 0.85;
      p.mesh.position.set(p.basePos.x - fl * 0.08, p.basePos.y - fl * 0.06, p.basePos.z - fl * 0.05);
      p.mesh.rotation.set(p.baseRot.x + fl * 0.28, p.baseRot.y - fl * 0.35, p.baseRot.z + fl * 0.42);
    }

    // Front-right endplate bends outward/downward and detaches at severe damage
    if (dp.fwEndplateR) {
      const p = dp.fwEndplateR;
      p.mesh.visible = fr < 0.85;
      p.mesh.position.set(p.basePos.x + fr * 0.08, p.basePos.y - fr * 0.06, p.basePos.z - fr * 0.05);
      p.mesh.rotation.set(p.baseRot.x + fr * 0.28, p.baseRot.y + fr * 0.35, p.baseRot.z - fr * 0.42);
    }

    // Upper front-wing flap twists asymmetrically on frontal hits
    if (dp.fwFlapUpper) {
      const p = dp.fwFlapUpper;
      const frontAvg = (fl + fr) * 0.5;
      const skew = fr - fl;
      p.mesh.visible = frontAvg < 0.92;
      p.mesh.position.set(p.basePos.x + skew * 0.04, p.basePos.y - frontAvg * 0.045, p.basePos.z - frontAvg * 0.06);
      p.mesh.rotation.set(p.baseRot.x - frontAvg * 0.22, p.baseRot.y + skew * 0.16, p.baseRot.z + skew * 0.14);
    }

    // Nose tip crunches back slightly on heavy frontal hits
    if (dp.noseTip) {
      const p = dp.noseTip;
      p.mesh.position.set(p.basePos.x, p.basePos.y - nose * 0.025, p.basePos.z - nose * 0.08);
      p.mesh.rotation.set(p.baseRot.x + nose * 0.12, p.baseRot.y, p.baseRot.z);
    }

    // Rear-wing endplates tilt/detach on rear impacts
    if (dp.rwEndplateL) {
      const p = dp.rwEndplateL;
      p.mesh.visible = rear < 0.88;
      p.mesh.position.set(p.basePos.x - rear * 0.05, p.basePos.y - rear * 0.03, p.basePos.z + rear * 0.04);
      p.mesh.rotation.set(p.baseRot.x - rear * 0.24, p.baseRot.y, p.baseRot.z + rear * 0.28);
    }
    if (dp.rwEndplateR) {
      const p = dp.rwEndplateR;
      p.mesh.visible = rear < 0.88;
      p.mesh.position.set(p.basePos.x + rear * 0.05, p.basePos.y - rear * 0.03, p.basePos.z + rear * 0.04);
      p.mesh.rotation.set(p.baseRot.x - rear * 0.24, p.baseRot.y, p.baseRot.z - rear * 0.28);
    }
  }

  public getSnapshot(): LabDamageSnapshot {
    const pct = Math.min(
      100,
      Math.round(((this.zones.fl + this.zones.fr + this.zones.rear + this.zones.nose) / 4) * 100)
    );
    return {
      pct,
      zones: { ...this.zones },
    };
  }

  public hasDamage(): boolean {
    return (
      this.zones.fl > 0.02 ||
      this.zones.fr > 0.02 ||
      this.zones.rear > 0.02 ||
      this.zones.nose > 0.02
    );
  }
}
