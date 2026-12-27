/**
 * Pure TypeScript deterministic spatial math helpers decoupled from React and Three.js.
 * Safe for execution in Web Workers and fixed-timestep simulation loops.
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface OBB2D {
  x: number;
  z: number;
  yaw: number;
  halfW: number;
  halfL: number;
}

export interface OBBContact {
  overlap: number;
  mtvX: number;
  mtvZ: number;
  cpX: number;
  cpZ: number;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

export function clampFinite(value: number, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return value < min ? min : value > max ? max : value;
}

export function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * clamp(t, 0, 1);
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function catmullRomScalar(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number
): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function dot2(ax: number, az: number, bx: number, bz: number): number {
  return ax * bx + az * bz;
}

export function lengthSq2(dx: number, dz: number): number {
  return dx * dx + dz * dz;
}

/**
 * Zero-allocation 4-axis Separating Axis Theorem (SAT) test for two 2D OBBs.
 * Writes result into `out` and returns true when overlapping.
 */
export function testOBBOverlap2D(
  ax: number,
  az: number,
  aYaw: number,
  aHalfW: number,
  aHalfL: number,
  bx: number,
  bz: number,
  bYaw: number,
  bHalfW: number,
  bHalfL: number,
  out: OBBContact
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const afx = Math.sin(aYaw);
  const afz = Math.cos(aYaw);
  const arx = afz;
  const arz = -afx;
  const bfx = Math.sin(bYaw);
  const bfz = Math.cos(bYaw);
  const brx = bfz;
  const brz = -bfx;

  let minOverlap = Infinity;
  let mtvX = 0;
  let mtvZ = 0;

  // Axis 0: A right
  let axisX = arx;
  let axisZ = arz;
  let projA = aHalfW;
  let projB = bHalfW * Math.abs(brx * axisX + brz * axisZ) + bHalfL * Math.abs(bfx * axisX + bfz * axisZ);
  let cDist = dx * axisX + dz * axisZ;
  let ov = projA + projB - Math.abs(cDist);
  if (ov <= 0) return false;
  if (ov < minOverlap) {
    minOverlap = ov;
    const sg = cDist >= 0 ? 1 : -1;
    mtvX = axisX * sg;
    mtvZ = axisZ * sg;
  }

  // Axis 1: A forward
  axisX = afx;
  axisZ = afz;
  projA = aHalfL;
  projB = bHalfW * Math.abs(brx * axisX + brz * axisZ) + bHalfL * Math.abs(bfx * axisX + bfz * axisZ);
  cDist = dx * axisX + dz * axisZ;
  ov = projA + projB - Math.abs(cDist);
  if (ov <= 0) return false;
  if (ov < minOverlap) {
    minOverlap = ov;
    const sg = cDist >= 0 ? 1 : -1;
    mtvX = axisX * sg;
    mtvZ = axisZ * sg;
  }

  // Axis 2: B right
  axisX = brx;
  axisZ = brz;
  projA = aHalfW * Math.abs(arx * axisX + arz * axisZ) + aHalfL * Math.abs(afx * axisX + afz * axisZ);
  projB = bHalfW;
  cDist = dx * axisX + dz * axisZ;
  ov = projA + projB - Math.abs(cDist);
  if (ov <= 0) return false;
  if (ov < minOverlap) {
    minOverlap = ov;
    const sg = cDist >= 0 ? 1 : -1;
    mtvX = axisX * sg;
    mtvZ = axisZ * sg;
  }

  // Axis 3: B forward
  axisX = bfx;
  axisZ = bfz;
  projA = aHalfW * Math.abs(arx * axisX + arz * axisZ) + aHalfL * Math.abs(afx * axisX + afz * axisZ);
  projB = bHalfL;
  cDist = dx * axisX + dz * axisZ;
  ov = projA + projB - Math.abs(cDist);
  if (ov <= 0) return false;
  if (ov < minOverlap) {
    minOverlap = ov;
    const sg = cDist >= 0 ? 1 : -1;
    mtvX = axisX * sg;
    mtvZ = axisZ * sg;
  }

  const sAR = mtvX * arx + mtvZ * arz >= 0 ? aHalfW : -aHalfW;
  const sAF = mtvX * afx + mtvZ * afz >= 0 ? aHalfL : -aHalfL;
  const sBR = -mtvX * brx - mtvZ * brz >= 0 ? bHalfW : -bHalfW;
  const sBF = -mtvX * bfx - mtvZ * bfz >= 0 ? bHalfL : -bHalfL;

  out.overlap = minOverlap;
  out.mtvX = mtvX;
  out.mtvZ = mtvZ;
  out.cpX = (ax + sAR * arx + sAF * afx + bx + sBR * brx + sBF * bfx) * 0.5;
  out.cpZ = (az + sAR * arz + sAF * afz + bz + sBR * brz + sBF * bfz) * 0.5;
  return true;
}
