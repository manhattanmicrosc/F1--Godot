import * as THREE from 'three';
import {createTeamLiveryTexture, SteeringWheelScreen} from './textures';
import type {CarDetailLevel, DriverInfo, TeamInfo, TireCompound} from './types';

export interface F1CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheels: [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh]; // FL, FR, RL, RR
  brakeDiscs: [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh];
  drsFlap: THREE.Object3D;
  rearLightMat: THREE.MeshBasicMaterial;
  steeringWheelGroup: THREE.Group | null;
  steeringScreen: SteeringWheelScreen | null;
  tireSidewallMats: THREE.MeshStandardMaterial[];
  setTireCompound: (compound: TireCompound) => void;
  updateVisuals: (
    steerAngle: number,
    wheelSpin: number,
    pitch: number,
    roll: number,
    drsOpen: boolean,
    brakeIntensity: number,
    harvestFlash: boolean,
    gear: number,
    speedKmh: number,
    rpmRatio: number,
    pitLimiter: boolean,
    dt?: number,
  ) => void;
  dispose: () => void;
}

export interface SharedCarAssets {
  carbonMat: THREE.MeshStandardMaterial;
  carbonGlossMat: THREE.MeshStandardMaterial;
  darkMetalMat: THREE.MeshStandardMaterial;
  titaniumMat: THREE.MeshStandardMaterial;
  tireTreadMat: THREE.MeshStandardMaterial;
  tireSidewallByCompound: Record<TireCompound, THREE.MeshStandardMaterial>;
  wheelCoverMat: THREE.MeshStandardMaterial;
  nutLeftMat: THREE.MeshStandardMaterial;
  nutRightMat: THREE.MeshStandardMaterial;
  caliperMat: THREE.MeshStandardMaterial;
  shadowTex: THREE.CanvasTexture;
  maxAnisotropy: number;
  // Shared sculpted geometries (reused across all 20 cars)
  shadowGeo: THREE.PlaneGeometry;
  floorGeo: THREE.ExtrudeGeometry;
  floorEdgeGeo: THREE.BoxGeometry;
  venturiStrakeGeo: THREE.BoxGeometry;
  diffuserGeo: THREE.BufferGeometry;
  diffuserStrakeGeo: THREE.BoxGeometry;
  monocoqueGeo: THREE.BufferGeometry;
  cockpitTubGeo: THREE.BoxGeometry;
  headrestGeo: THREE.BoxGeometry;
  noseGeo: THREE.BufferGeometry;
  noseTipGeo: THREE.BufferGeometry;
  sidepodLGeo: THREE.BufferGeometry;
  sidepodRGeo: THREE.BufferGeometry;
  sidepodLiveryPlateGeo: THREE.PlaneGeometry;
  intakeFrameGeo: THREE.BoxGeometry;
  intakeDarkGeo: THREE.BoxGeometry;
  engineCoverGeo: THREE.BufferGeometry;
  airboxGeo: THREE.BufferGeometry;
  airboxHoleGeo: THREE.CylinderGeometry;
  tCamGeo: THREE.BoxGeometry;
  sharkFinGeo: THREE.ExtrudeGeometry;
  fwMainGeo: THREE.BufferGeometry;
  fwFlap1Geo: THREE.BufferGeometry;
  fwFlap2Geo: THREE.BufferGeometry;
  fwFlap3Geo: THREE.BufferGeometry;
  fwEndplateGeo: THREE.ExtrudeGeometry;
  fwDiveplaneGeo: THREE.BoxGeometry;
  rwPylonGeo: THREE.ExtrudeGeometry;
  rwMainGeo: THREE.BufferGeometry;
  beamWingGeo: THREE.BufferGeometry;
  drsFlapGeo: THREE.BufferGeometry;
  drsActuatorGeo: THREE.CylinderGeometry;
  rwEndplateGeo: THREE.ExtrudeGeometry;
  haloCenterGeo: THREE.TubeGeometry;
  haloLeftGeo: THREE.TubeGeometry;
  haloRightGeo: THREE.TubeGeometry;
  helmetGeo: THREE.SphereGeometry;
  helmetAeroGeo: THREE.BoxGeometry;
  visorGeo: THREE.SphereGeometry;
  hansGeo: THREE.TorusGeometry;
  exhaustGeo: THREE.CylinderGeometry;
  wastegateGeo: THREE.CylinderGeometry;
  rearLightGeo: THREE.BoxGeometry;
  mirrorGeo: THREE.BoxGeometry;
  mirrorStayGeo: THREE.BoxGeometry;
  pitotGeo: THREE.CylinderGeometry;
  armFrontUpperGeo: THREE.BoxGeometry;
  armFrontLowerGeo: THREE.BoxGeometry;
  armRearGeo: THREE.BoxGeometry;
  pullrodGeo: THREE.BoxGeometry;
  frontWheelGeo: THREE.BufferGeometry;
  rearWheelGeo: THREE.BufferGeometry;
  wheelRimDiscFGeo: THREE.CylinderGeometry;
  wheelRimDiscRGeo: THREE.CylinderGeometry;
  wheelCoverRingFGeo: THREE.TorusGeometry;
  wheelCoverRingRGeo: THREE.TorusGeometry;
  wheelNutGeo: THREE.CylinderGeometry;
  sidewallDiscFGeo: THREE.RingGeometry;
  sidewallDiscRGeo: THREE.RingGeometry;
  discGeo: THREE.CylinderGeometry;
  caliperGeo: THREE.BoxGeometry;
  brakeDuctGeo: THREE.CylinderGeometry;
  // Player cockpit steering wheel shared parts
  wheelYokeGeo: THREE.ExtrudeGeometry;
  wheelGripGeo: THREE.CylinderGeometry;
  wheelBrowGeo: THREE.BoxGeometry;
  wheelPaddleGeo: THREE.BoxGeometry;
  brakeDiscTex: THREE.CanvasTexture | null;
  fwSlotBracketGeo: THREE.BoxGeometry;
  tCamLensGeo: THREE.CylinderGeometry;
  shoulderGeo: THREE.BoxGeometry;
  beltGeo: THREE.BoxGeometry;
  armSleeveGeo: THREE.CylinderGeometry;
  gloveGeo: THREE.SphereGeometry;
}

interface LoftSection {
  z: number;
  cx?: number;
  cy: number;
  rx: number;
  ryTop: number;
  ryBot: number;
  /** Superellipse exponent (2 = ellipse, 3.2 = sculpted flat-sided F1 tub) */
  expTop?: number;
  expBot?: number;
  /** Shifts widest point vertically (-1 bottom .. +1 top) */
  shoulder?: number;
  /** Asymmetric inward/outward pinch for sidepods */
  skewX?: number;
}

/**
 * Generates a smooth, watertight, outward-wound lofted BufferGeometry from cross-sections
 * ordered from rear (lowest Z) to front (highest Z).
 */
function createLoftedGeometry(sections: LoftSection[], radialSegs = 20): THREE.BufferGeometry {
  const numS = sections.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < numS; s++) {
    const sec = sections[s];
    const cx = sec.cx ?? 0;
    const eTop = sec.expTop ?? 2.2;
    const eBot = sec.expBot ?? 2.2;
    const shoulder = sec.shoulder ?? 0;
    const skewX = sec.skewX ?? 0;
    const u = s / Math.max(1, numS - 1);

    for (let i = 0; i <= radialSegs; i++) {
      const v = i / radialSegs;
      const theta = v * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      const ry = st >= 0 ? sec.ryTop : sec.ryBot;
      const exp = st >= 0 ? eTop : eBot;
      const xShape = Math.sign(ct) * Math.pow(Math.abs(ct), 2 / exp);
      const yShape = Math.sign(st) * Math.pow(Math.abs(st), 2 / exp);

      const x = cx + xShape * sec.rx + yShape * skewX;
      const y = sec.cy + yShape * ry + (1 - Math.abs(yShape)) * shoulder * 0.03;

      positions.push(x, y, sec.z);
      uvs.push(u, v);
    }
  }

  const ringStride = radialSegs + 1;
  for (let s = 0; s < numS - 1; s++) {
    for (let i = 0; i < radialSegs; i++) {
      const a = s * ringStride + i;
      const b = s * ringStride + i + 1;
      const c = (s + 1) * ringStride + i + 1;
      const d = (s + 1) * ringStride + i;
      // Outward winding for increasing Z, counter-clockwise theta
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Rear cap (facing -Z)
  const rearSec = sections[0];
  const rearCenterIdx = positions.length / 3;
  positions.push(rearSec.cx ?? 0, rearSec.cy, rearSec.z);
  uvs.push(0, 0.5);
  for (let i = 0; i < radialSegs; i++) {
    indices.push(rearCenterIdx, i + 1, i);
  }

  // Front cap (facing +Z)
  const frontSec = sections[numS - 1];
  const frontStart = (numS - 1) * ringStride;
  const frontCenterIdx = positions.length / 3;
  positions.push(frontSec.cx ?? 0, frontSec.cy, frontSec.z);
  uvs.push(1, 0.5);
  for (let i = 0; i < radialSegs; i++) {
    indices.push(frontCenterIdx, frontStart + i, frontStart + i + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a swept, curved, cambered airfoil wing across X (symmetric around x=0)
 * with realistic F1 spoon dip, tip washout lift, and progressive chord twist.
 */
function createWingGeometry(
  halfSpan: number,
  chordCenter: number,
  chordTip: number,
  thickness: number,
  sweepZ: number,
  archY: number,
  angleOfAttack: number,
  segmentsX = 24,
  spoonDip = 0,
  tipLift = 0,
  tipTwist = 0,
  camberRatio = 0.42,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const chordSegs = 16;

  for (let s = 0; s <= segmentsX; s++) {
    const t = s / segmentsX; // 0..1 across span
    const side = t * 2 - 1; // -1..+1
    const absSide = Math.abs(side);
    const x = side * halfSpan;
    const chord = chordCenter + (chordTip - chordCenter) * Math.pow(absSide, 1.35);
    const zOffset = -sweepZ * Math.pow(absSide, 1.48);
    // Authentic modern F1 front wing contour: subtle central spoon dip, gentle Y250 arch, outer tip outwash lift
    const waveArch = Math.sin(absSide * Math.PI) * archY * 0.42;
    const yOffset =
      archY * 0.58 * (1 - absSide * absSide) +
      waveArch -
      spoonDip * Math.pow(Math.max(0, 1 - absSide * 1.55), 2.1) +
      tipLift * Math.pow(absSide, 2.35);
    const localAoA = angleOfAttack + tipTwist * Math.pow(absSide, 1.55);
    const ca = Math.cos(localAoA);
    const sa = Math.sin(localAoA);

    for (let i = 0; i <= chordSegs; i++) {
      const v = i / chordSegs;
      const theta = v * Math.PI * 2;
      // Bias slightly sharper trailing edge and fuller rounded leading edge
      const cRaw = Math.cos(theta);
      const lz = cRaw * (chord * 0.5);
      const normZ = cRaw; // -1 trailing .. +1 leading
      const teTaper = 0.55 + 0.45 * (normZ * 0.5 + 0.5);
      const camber = thickness * camberRatio * (1 - normZ * normZ);
      const ly = Math.sin(theta) * (thickness * 0.5 * teTaper) + camber;
      const rz = lz * ca - ly * sa + zOffset;
      const ry = lz * sa + ly * ca + yOffset;
      positions.push(x, ry, rz);
      uvs.push(t, v);
    }
  }

  const stride = chordSegs + 1;
  for (let s = 0; s < segmentsX; s++) {
    for (let i = 0; i < chordSegs; i++) {
      const a = s * stride + i;
      const b = s * stride + i + 1;
      const c = (s + 1) * stride + i + 1;
      const d = (s + 1) * stride + i;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a realistic rounded-shoulder F1 slick tire carcass oriented around X axis.
 */
function createTireCarcassGeometry(radius: number, width: number, radialSegs = 28): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shoulderR = radius * 0.965;
  const innerR = radius * 0.54;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(innerR, -hw * 0.92),
    new THREE.Vector2(radius * 0.78, -hw * 1.0),
    new THREE.Vector2(shoulderR, -hw * 0.96),
    new THREE.Vector2(radius, -hw * 0.78),
    new THREE.Vector2(radius, hw * 0.78),
    new THREE.Vector2(shoulderR, hw * 0.96),
    new THREE.Vector2(radius * 0.78, hw * 1.0),
    new THREE.Vector2(innerR, hw * 0.92),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  // Orient cylinder axis along X so rotation.x rolls the wheel forward
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createSidepodGeometry(sideSign: 1 | -1): THREE.BufferGeometry {
  // Modern 2026-spec ground-effect undercut & deep downwash ramp tapering tightly into Coke-bottle rear
  const s = sideSign;
  return createLoftedGeometry(
    [
      {z: -1.52, cx: s * 0.20, cy: 0.27, rx: 0.065, ryTop: 0.08, ryBot: 0.055, expTop: 2.0, expBot: 2.6},
      {z: -1.06, cx: s * 0.37, cy: 0.33, rx: 0.175, ryTop: 0.13, ryBot: 0.09, expTop: 2.3, expBot: 3.1, skewX: -s * 0.05},
      {z: -0.56, cx: s * 0.56, cy: 0.40, rx: 0.305, ryTop: 0.185, ryBot: 0.13, expTop: 2.7, expBot: 3.5, skewX: -s * 0.08},
      {z: -0.02, cx: s * 0.65, cy: 0.445, rx: 0.335, ryTop: 0.195, ryBot: 0.145, expTop: 3.0, expBot: 3.6, skewX: -s * 0.09},
      {z: 0.46, cx: s * 0.64, cy: 0.47, rx: 0.31, ryTop: 0.185, ryBot: 0.155, expTop: 3.2, expBot: 3.6, skewX: -s * 0.07},
      {z: 0.84, cx: s * 0.59, cy: 0.485, rx: 0.265, ryTop: 0.145, ryBot: 0.13, expTop: 3.4, expBot: 3.6, skewX: -s * 0.04},
    ],
    22,
  );
}

export function createSharedCarAssets(
  carbonTex: THREE.CanvasTexture,
  shadowTex: THREE.CanvasTexture,
  tireTreadTex: THREE.CanvasTexture,
  tireSidewallTextures: Record<TireCompound, THREE.CanvasTexture>,
  maxAnisotropy: number,
  carbonBumpTex?: THREE.CanvasTexture,
  brakeDiscTex?: THREE.CanvasTexture,
): SharedCarAssets {
  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    bumpMap: carbonBumpTex ?? null,
    bumpScale: 0.005,
    roughness: 0.58,
    metalness: 0.14,
    envMapIntensity: 0.62,
  });

  const carbonGlossMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    bumpMap: carbonBumpTex ?? null,
    bumpScale: 0.003,
    roughness: 0.36,
    metalness: 0.22,
    envMapIntensity: 0.84,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262b34,
    roughness: 0.30,
    metalness: 0.86,
    envMapIntensity: 1.05,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b4,
    roughness: 0.22,
    metalness: 0.94,
    envMapIntensity: 1.35,
  });

  const tireTreadMat = new THREE.MeshStandardMaterial({
    map: tireTreadTex,
    roughness: 0.90,
    metalness: 0.02,
    envMapIntensity: 0.42,
  });

  const makeSidewall = (tex: THREE.CanvasTexture) =>
    new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.78,
      metalness: 0.03,
      envMapIntensity: 0.50,
      side: THREE.DoubleSide,
    });

  const tireSidewallByCompound: Record<TireCompound, THREE.MeshStandardMaterial> = {
    soft: makeSidewall(tireSidewallTextures.soft),
    medium: makeSidewall(tireSidewallTextures.medium),
    hard: makeSidewall(tireSidewallTextures.hard),
  };

  const wheelCoverMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    roughness: 0.48,
    metalness: 0.38,
    envMapIntensity: 0.72,
  });

  // Authentic F1 left/right reverse-thread wheel nut colors
  const nutLeftMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.28,
    metalness: 0.80,
    envMapIntensity: 1.05,
  });
  const nutRightMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.28,
    metalness: 0.80,
    envMapIntensity: 1.05,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xd4a017,
    roughness: 0.36,
    metalness: 0.68,
    envMapIntensity: 0.95,
  });

  // Stepped Venturi floor plank shape (top-down XZ extruded along Y)
  const floorShape = new THREE.Shape();
  floorShape.moveTo(-0.32, 1.32);
  floorShape.lineTo(0.32, 1.32);
  floorShape.lineTo(0.95, 0.92);
  floorShape.lineTo(0.98, -1.18);
  floorShape.lineTo(0.76, -1.42);
  floorShape.lineTo(0.58, -1.92);
  floorShape.lineTo(-0.58, -1.92);
  floorShape.lineTo(-0.76, -1.42);
  floorShape.lineTo(-0.98, -1.18);
  floorShape.lineTo(-0.95, 0.92);
  floorShape.closePath();

  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: 0.088,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  // Lay flat on XZ plane with nose pointing +Z (local Y spans -0.10 .. +0.012)
  floorGeo.rotateX(Math.PI / 2);

  // Rear diffuser sculpted expanding Venturi tunnel with upward-kicked exit ramp
  const diffuserGeo = createLoftedGeometry(
    [
      {z: -2.36, cy: 0.315, rx: 0.58, ryTop: 0.145, ryBot: 0.032, expTop: 3.4, expBot: 4.2},
      {z: -2.14, cy: 0.255, rx: 0.565, ryTop: 0.115, ryBot: 0.04, expTop: 3.5, expBot: 4.1},
      {z: -1.94, cy: 0.215, rx: 0.555, ryTop: 0.088, ryBot: 0.048, expTop: 3.6, expBot: 4.0},
      {z: -1.72, cy: 0.195, rx: 0.545, ryTop: 0.072, ryBot: 0.056, expTop: 3.6, expBot: 4.0},
    ],
    22,
  );

  // Sculpted Monocoque Chassis Tub with raised protective shoulders
  const monocoqueGeo = createLoftedGeometry(
    [
      {z: -1.18, cy: 0.44, rx: 0.24, ryTop: 0.23, ryBot: 0.22, expTop: 2.4, expBot: 2.8},
      {z: -0.45, cy: 0.465, rx: 0.33, ryTop: 0.255, ryBot: 0.24, expTop: 2.9, expBot: 3.2},
      {z: 0.22, cy: 0.48, rx: 0.355, ryTop: 0.25, ryBot: 0.26, expTop: 3.3, expBot: 3.4},
      {z: 0.90, cy: 0.46, rx: 0.285, ryTop: 0.195, ryBot: 0.235, expTop: 3.1, expBot: 3.3},
      {z: 1.32, cy: 0.425, rx: 0.22, ryTop: 0.145, ryBot: 0.185, expTop: 2.9, expBot: 3.1},
    ],
    24,
  );

  // Authentic modern 2024-2026 low drooped F1 nose cone tapering cleanly inward-down onto the front wing
  const noseGeo = createLoftedGeometry(
    [
      {z: 1.22, cy: 0.428, rx: 0.232, ryTop: 0.146, ryBot: 0.172, expTop: 2.8, expBot: 2.6},
      {z: 1.54, cy: 0.390, rx: 0.202, ryTop: 0.126, ryBot: 0.145, expTop: 2.7, expBot: 2.5},
      {z: 1.86, cy: 0.336, rx: 0.172, ryTop: 0.104, ryBot: 0.116, expTop: 2.6, expBot: 2.4},
      {z: 2.16, cy: 0.279, rx: 0.142, ryTop: 0.084, ryBot: 0.090, expTop: 2.5, expBot: 2.3},
      {z: 2.44, cy: 0.230, rx: 0.120, ryTop: 0.066, ryBot: 0.068, expTop: 2.3, expBot: 2.15},
      {z: 2.68, cy: 0.194, rx: 0.104, ryTop: 0.052, ryBot: 0.049, expTop: 2.2, expBot: 2.05},
      {z: 2.84, cy: 0.168, rx: 0.086, ryTop: 0.038, ryBot: 0.034, expTop: 2.05, expBot: 2.0},
    ],
    32,
  );

  // Rounded duckbill F1 nose tip tucked slightly inward & downward onto the front wing mainplane
  const noseTipGeo = createLoftedGeometry(
    [
      {z: 2.64, cy: 0.196, rx: 0.106, ryTop: 0.054, ryBot: 0.048, expTop: 2.2, expBot: 2.05},
      {z: 2.80, cy: 0.170, rx: 0.092, ryTop: 0.040, ryBot: 0.035, expTop: 2.05, expBot: 2.0},
      {z: 2.90, cy: 0.156, rx: 0.072, ryTop: 0.028, ryBot: 0.024, expTop: 2.0, expBot: 2.0},
      {z: 2.95, cy: 0.146, rx: 0.044, ryTop: 0.017, ryBot: 0.015, expTop: 2.0, expBot: 2.0},
    ],
    28,
  );

  // Sculpted Teardrop Engine Cover tapering aggressively into rear Coke bottle
  const engineCoverGeo = createLoftedGeometry(
    [
      {z: -1.94, cy: 0.42, rx: 0.075, ryTop: 0.15, ryBot: 0.10, expTop: 1.9, expBot: 2.3},
      {z: -1.42, cy: 0.56, rx: 0.165, ryTop: 0.275, ryBot: 0.18, expTop: 2.2, expBot: 2.6},
      {z: -0.82, cy: 0.655, rx: 0.23, ryTop: 0.345, ryBot: 0.235, expTop: 2.5, expBot: 2.8},
      {z: -0.24, cy: 0.69, rx: 0.255, ryTop: 0.365, ryBot: 0.245, expTop: 2.6, expBot: 2.9},
      {z: 0.08, cy: 0.665, rx: 0.235, ryTop: 0.325, ryBot: 0.235, expTop: 2.4, expBot: 2.7},
    ],
    22,
  );

  // Roll Hoop Airbox Intake
  const airboxGeo = createLoftedGeometry(
    [
      {z: -0.45, cy: 0.92, rx: 0.16, ryTop: 0.16, ryBot: 0.11, expTop: 2.2, expBot: 2.8},
      {z: -0.02, cy: 0.93, rx: 0.17, ryTop: 0.15, ryBot: 0.11, expTop: 2.2, expBot: 2.8},
    ],
    16,
  );

  // Swept Shark Fin
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0.22);
  finShape.lineTo(1.22, 0.02);
  finShape.lineTo(1.32, -0.14);
  finShape.lineTo(0, -0.22);
  finShape.closePath();
  const sharkFinGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  sharkFinGeo.center();
  sharkFinGeo.rotateY(Math.PI / 2);

  // Razor-thin curved outwash-flared F1 Front Wing Endplates
  const fwEpShape = new THREE.Shape();
  fwEpShape.moveTo(-0.39, -0.092);
  fwEpShape.lineTo(0.28, -0.092);
  fwEpShape.bezierCurveTo(0.41, -0.03, 0.38, 0.17, 0.15, 0.295);
  fwEpShape.bezierCurveTo(-0.08, 0.325, -0.26, 0.23, -0.37, 0.13);
  fwEpShape.quadraticCurveTo(-0.41, 0.02, -0.39, -0.092);
  const fwEndplateGeo = new THREE.ExtrudeGeometry(fwEpShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.0035,
    bevelSize: 0.0025,
    bevelSegments: 2,
    curveSegments: 18,
  });
  fwEndplateGeo.center();
  fwEndplateGeo.rotateY(Math.PI / 2);

  // Sculpted Modern Rolled-Corner Hourglass Rear Wing Endplates
  const rwEpShape = new THREE.Shape();
  rwEpShape.moveTo(-0.24, -0.28);
  rwEpShape.quadraticCurveTo(0.02, -0.26, 0.22, -0.28);
  rwEpShape.bezierCurveTo(0.30, -0.10, 0.34, 0.12, 0.26, 0.30);
  rwEpShape.quadraticCurveTo(0.02, 0.34, -0.24, 0.28);
  rwEpShape.bezierCurveTo(-0.34, 0.10, -0.30, -0.12, -0.24, -0.28);
  const rwEndplateGeo = new THREE.ExtrudeGeometry(rwEpShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 16,
  });
  rwEndplateGeo.center();
  rwEndplateGeo.rotateY(Math.PI / 2);

  // Sculpted Curved Swan-Neck Rear Wing Pylon
  const pylonShape = new THREE.Shape();
  pylonShape.moveTo(-0.18, -0.34);
  pylonShape.lineTo(-0.02, -0.34);
  pylonShape.bezierCurveTo(0.06, -0.10, 0.14, 0.10, 0.22, 0.32);
  pylonShape.quadraticCurveTo(0.18, 0.42, 0.08, 0.38);
  pylonShape.bezierCurveTo(0.0, 0.16, -0.10, -0.10, -0.18, -0.34);
  const rwPylonGeo = new THREE.ExtrudeGeometry(pylonShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 14,
  });
  rwPylonGeo.center();
  rwPylonGeo.rotateY(Math.PI / 2);

  // Authentic Y-Shaped 3D F1 Halo (TubeGeometry along CatmullRom curves!)
  const haloCenterCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.62, 1.04),
    new THREE.Vector3(0, 0.72, 0.9),
    new THREE.Vector3(0, 0.79, 0.78),
  ]);
  const haloLeftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.79, 0.78),
    new THREE.Vector3(0.24, 0.78, 0.66),
    new THREE.Vector3(0.32, 0.75, 0.36),
    new THREE.Vector3(0.28, 0.67, 0.04),
  ]);
  const haloRightCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.79, 0.78),
    new THREE.Vector3(-0.24, 0.78, 0.66),
    new THREE.Vector3(-0.32, 0.75, 0.36),
    new THREE.Vector3(-0.28, 0.67, 0.04),
  ]);

  // Sculpted Butterfly Steering Wheel Yoke
  const wheelShape = new THREE.Shape();
  wheelShape.moveTo(-0.125, 0.068);
  wheelShape.lineTo(0.125, 0.068);
  wheelShape.quadraticCurveTo(0.158, 0.068, 0.163, 0.032);
  wheelShape.lineTo(0.167, -0.046);
  wheelShape.quadraticCurveTo(0.16, -0.078, 0.125, -0.076);
  wheelShape.lineTo(0.088, -0.074);
  wheelShape.quadraticCurveTo(0.064, -0.052, 0.0, -0.052);
  wheelShape.quadraticCurveTo(-0.064, -0.052, -0.088, -0.074);
  wheelShape.lineTo(-0.125, -0.076);
  wheelShape.quadraticCurveTo(-0.16, -0.078, -0.167, -0.046);
  wheelShape.lineTo(-0.163, 0.032);
  wheelShape.quadraticCurveTo(-0.158, 0.068, -0.125, 0.068);
  const wheelYokeGeo = new THREE.ExtrudeGeometry(wheelShape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  wheelYokeGeo.center();

  const wheelGripGeo = new THREE.CylinderGeometry(0.019, 0.017, 0.125, 10);
  const discGeo = new THREE.CylinderGeometry(0.195, 0.195, 0.045, 16);
  discGeo.rotateZ(Math.PI / 2);

  const sidewallDiscFGeo = new THREE.RingGeometry(0.165, 0.348, 28);
  const sidewallDiscRGeo = new THREE.RingGeometry(0.168, 0.352, 28);

  const wheelRimDiscFGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.305, 22);
  wheelRimDiscFGeo.rotateZ(Math.PI / 2);
  const wheelRimDiscRGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.388, 22);
  wheelRimDiscRGeo.rotateZ(Math.PI / 2);

  const wheelCoverRingFGeo = new THREE.TorusGeometry(0.195, 0.014, 8, 24);
  wheelCoverRingFGeo.rotateY(Math.PI / 2);
  const wheelCoverRingRGeo = new THREE.TorusGeometry(0.2, 0.014, 8, 24);
  wheelCoverRingRGeo.rotateY(Math.PI / 2);

  const wheelNutGeo = new THREE.CylinderGeometry(0.036, 0.042, 0.075, 6);
  wheelNutGeo.rotateZ(Math.PI / 2);

  const brakeDuctGeo = new THREE.CylinderGeometry(0.19, 0.17, 0.11, 14);
  brakeDuctGeo.rotateZ(Math.PI / 2);

  const exhaustGeo = new THREE.CylinderGeometry(0.062, 0.072, 0.32, 14);
  exhaustGeo.rotateX(Math.PI / 2);
  const wastegateGeo = new THREE.CylinderGeometry(0.022, 0.025, 0.22, 8);
  wastegateGeo.rotateX(Math.PI / 2);

  const airboxHoleGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12);
  airboxHoleGeo.rotateX(Math.PI / 2);

  const pitotGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.18, 6);

  return {
    carbonMat,
    carbonGlossMat,
    darkMetalMat,
    titaniumMat,
    tireTreadMat,
    tireSidewallByCompound,
    wheelCoverMat,
    nutLeftMat,
    nutRightMat,
    caliperMat,
    shadowTex,
    maxAnisotropy,
    shadowGeo: new THREE.PlaneGeometry(2.85, 6.1),
    floorGeo,
    floorEdgeGeo: new THREE.BoxGeometry(0.04, 0.09, 2.05),
    venturiStrakeGeo: new THREE.BoxGeometry(0.022, 0.1, 0.56),
    diffuserGeo,
    diffuserStrakeGeo: new THREE.BoxGeometry(0.018, 0.19, 0.56),
    monocoqueGeo,
    cockpitTubGeo: new THREE.BoxGeometry(0.42, 0.18, 0.88),
    headrestGeo: new THREE.BoxGeometry(0.46, 0.12, 0.32),
    noseGeo,
    noseTipGeo,
    sidepodLGeo: createSidepodGeometry(1),
    sidepodRGeo: createSidepodGeometry(-1),
    sidepodLiveryPlateGeo: new THREE.PlaneGeometry(1.18, 0.26),
    intakeFrameGeo: new THREE.BoxGeometry(0.42, 0.16, 0.1),
    intakeDarkGeo: new THREE.BoxGeometry(0.35, 0.11, 0.12),
    engineCoverGeo,
    airboxGeo,
    airboxHoleGeo,
    tCamGeo: new THREE.BoxGeometry(0.34, 0.048, 0.12),
    sharkFinGeo,
    fwMainGeo: createWingGeometry(1.00, 0.34, 0.23, 0.036, 0.28, 0.038, 0.06, 32, 0.034, 0.042, 0.07, 0.48),
    fwFlap1Geo: createWingGeometry(0.985, 0.18, 0.135, 0.028, 0.27, 0.040, 0.16, 30, 0.028, 0.052, 0.09, 0.50),
    fwFlap2Geo: createWingGeometry(0.96, 0.155, 0.115, 0.024, 0.255, 0.036, 0.26, 28, 0.024, 0.060, 0.105, 0.52),
    fwFlap3Geo: createWingGeometry(0.935, 0.135, 0.092, 0.021, 0.24, 0.032, 0.36, 26, 0.020, 0.066, 0.12, 0.52),
    fwEndplateGeo,
    fwDiveplaneGeo: new THREE.BoxGeometry(0.09, 0.02, 0.36),
    rwPylonGeo,
    rwMainGeo: createWingGeometry(0.55, 0.29, 0.26, 0.052, 0.02, 0.018, 0.13, 22, 0.046, 0.024, -0.02, 0.52),
    beamWingGeo: createWingGeometry(0.49, 0.18, 0.14, 0.034, 0.04, 0.012, 0.22, 18, 0.02, 0.018, 0.0, 0.45),
    drsFlapGeo: createWingGeometry(0.52, 0.215, 0.195, 0.038, 0.015, 0.014, 0.02, 20, 0.028, 0.016, 0.0, 0.42),
    drsActuatorGeo: new THREE.CylinderGeometry(0.024, 0.032, 0.28, 12),
    rwEndplateGeo,
    haloCenterGeo: new THREE.TubeGeometry(haloCenterCurve, 12, 0.028, 10, false),
    haloLeftGeo: new THREE.TubeGeometry(haloLeftCurve, 16, 0.03, 10, false),
    haloRightGeo: new THREE.TubeGeometry(haloRightCurve, 16, 0.03, 10, false),
    helmetGeo: new THREE.SphereGeometry(0.155, 18, 14),
    helmetAeroGeo: new THREE.BoxGeometry(0.18, 0.026, 0.1),
    visorGeo: new THREE.SphereGeometry(0.161, 14, 10, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.32, Math.PI * 0.22),
    hansGeo: new THREE.TorusGeometry(0.16, 0.032, 8, 16, Math.PI * 1.25),
    exhaustGeo,
    wastegateGeo,
    rearLightGeo: new THREE.BoxGeometry(0.072, 0.165, 0.06),
    mirrorGeo: new THREE.BoxGeometry(0.22, 0.068, 0.12),
    mirrorStayGeo: new THREE.BoxGeometry(0.24, 0.018, 0.03),
    pitotGeo,
    armFrontUpperGeo: new THREE.BoxGeometry(0.74, 0.026, 0.065),
    armFrontLowerGeo: new THREE.BoxGeometry(0.74, 0.024, 0.075),
    armRearGeo: new THREE.BoxGeometry(0.8, 0.028, 0.075),
    pullrodGeo: new THREE.BoxGeometry(0.66, 0.02, 0.035),
    frontWheelGeo: createTireCarcassGeometry(0.36, 0.33, 28),
    rearWheelGeo: createTireCarcassGeometry(0.365, 0.42, 28),
    wheelRimDiscFGeo,
    wheelRimDiscRGeo,
    wheelCoverRingFGeo,
    wheelCoverRingRGeo,
    wheelNutGeo,
    sidewallDiscFGeo,
    sidewallDiscRGeo,
    discGeo,
    caliperGeo: new THREE.BoxGeometry(0.09, 0.13, 0.12),
    brakeDuctGeo,
    wheelYokeGeo,
    wheelGripGeo,
    wheelBrowGeo: new THREE.BoxGeometry(0.22, 0.012, 0.028),
    wheelPaddleGeo: new THREE.BoxGeometry(0.055, 0.022, 0.006),
    brakeDiscTex: brakeDiscTex ?? null,
    fwSlotBracketGeo: new THREE.BoxGeometry(0.014, 0.085, 0.048),
    tCamLensGeo: new THREE.CylinderGeometry(0.016, 0.016, 0.03, 10),
    shoulderGeo: new THREE.BoxGeometry(0.32, 0.14, 0.2),
    beltGeo: new THREE.BoxGeometry(0.045, 0.018, 0.22),
    armSleeveGeo: new THREE.CylinderGeometry(0.038, 0.044, 0.34, 8),
    gloveGeo: new THREE.SphereGeometry(0.036, 10, 8),
  };
}

export function disposeSharedCarAssets(assets: SharedCarAssets): void {
  assets.carbonMat.map?.dispose();
  assets.carbonMat.bumpMap?.dispose();
  assets.tireTreadMat.map?.dispose();
  for (const m of Object.values(assets.tireSidewallByCompound)) {
    m.map?.dispose();
    m.dispose();
  }
  assets.shadowTex.dispose();
  assets.brakeDiscTex?.dispose();

  const mats: THREE.Material[] = [
    assets.carbonMat,
    assets.carbonGlossMat,
    assets.darkMetalMat,
    assets.titaniumMat,
    assets.tireTreadMat,
    assets.wheelCoverMat,
    assets.nutLeftMat,
    assets.nutRightMat,
    assets.caliperMat,
  ];
  for (const m of mats) m.dispose();

  for (const val of Object.values(assets)) {
    if (val instanceof THREE.BufferGeometry) {
      val.dispose();
    }
  }
}

/**
 * Builds an upgraded sculpted 3D Formula 1 car with 100% API compatibility
 * with the original F1CarRig contract. Car faces +Z, tires rest flush at y = 0.
 */
export function buildF1Car(
  team: TeamInfo,
  driver: DriverInfo,
  compound: TireCompound,
  assets: SharedCarAssets,
  isPlayer: boolean,
  castShadow: boolean,
  detailLevel: CarDetailLevel = isPlayer ? 'hero' : 'ai',
  useClearcoat = false,
  receiveShadow = castShadow,
): F1CarRig {
  const isHero = detailLevel === 'hero';
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposableMaterials: THREE.Material[] = [];
  const disposableTextures: THREE.Texture[] = [];
  const disposableGeometries: THREE.BufferGeometry[] = [];

  // Ground contact shadow plane
  const shadowMat = new THREE.MeshBasicMaterial({
    map: assets.shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.58,
  });
  disposableMaterials.push(shadowMat);
  const shadowMesh = new THREE.Mesh(assets.shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.022, 0.12);
  root.add(shadowMesh);

  // Physically calibrated automotive paint (smooth clearcoat highlights without plastic glare)
  const liveryTex = createTeamLiveryTexture(team, driver.number, assets.maxAnisotropy);
  disposableTextures.push(liveryTex);

  const isMatte = team.chassisStyle === 'matte';
  const isMetallic = team.chassisStyle === 'metallic';
  const paintRoughness = isMatte ? 0.48 : isMetallic ? 0.26 : 0.22;
  const paintMetalness = isMetallic ? 0.64 : isMatte ? 0.14 : 0.18;
  const coatStrength = isMatte ? 0.28 : isMetallic ? 0.95 : 1.0;
  const coatRough = isMatte ? 0.36 : isMetallic ? 0.08 : 0.06;
  const coatIor = isMetallic ? 1.52 : isMatte ? 1.46 : 1.50;
  const coatReflect = isMatte ? 0.55 : isMetallic ? 0.90 : 0.85;
  const coatEnv = isMatte ? 0.88 : isMetallic ? 1.32 : 1.25;

  const enableClearcoat = useClearcoat;
  const paintMat = enableClearcoat
    ? new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(team.primaryColor),
        roughness: paintRoughness,
        metalness: paintMetalness,
        clearcoat: coatStrength,
        clearcoatRoughness: coatRough,
        ior: coatIor,
        reflectivity: coatReflect,
        envMapIntensity: coatEnv,
      })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(team.primaryColor),
        roughness: paintRoughness + 0.04,
        metalness: paintMetalness,
        envMapIntensity: coatEnv * 0.86,
      });
  const liveryPlateMat = enableClearcoat
    ? new THREE.MeshPhysicalMaterial({
        map: liveryTex,
        roughness: paintRoughness + 0.02,
        metalness: paintMetalness * 0.65,
        clearcoat: coatStrength * 0.92,
        clearcoatRoughness: coatRough + 0.02,
        ior: coatIor,
        reflectivity: coatReflect,
        envMapIntensity: coatEnv * 0.9,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    : new THREE.MeshStandardMaterial({
        map: liveryTex,
        roughness: paintRoughness + 0.05,
        metalness: paintMetalness * 0.65,
        envMapIntensity: coatEnv * 0.82,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
  const accentMat = enableClearcoat
    ? new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(team.accentColor),
        roughness: 0.25,
        metalness: 0.28,
        clearcoat: 0.85,
        clearcoatRoughness: 0.09,
        ior: 1.50,
        reflectivity: 0.82,
        envMapIntensity: 1.15,
      })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(team.accentColor),
        roughness: 0.28,
        metalness: 0.28,
        envMapIntensity: 0.98,
      });
  const secondaryMat = enableClearcoat
    ? new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(team.secondaryColor),
        roughness: 0.34,
        metalness: 0.22,
        clearcoat: 0.55,
        clearcoatRoughness: 0.18,
        ior: 1.48,
        reflectivity: 0.72,
        envMapIntensity: 1.02,
      })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(team.secondaryColor),
        roughness: 0.38,
        metalness: 0.22,
        envMapIntensity: 0.9,
      });
  const helmetMat = enableClearcoat
    ? new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(driver.helmetColor),
        roughness: 0.16,
        metalness: 0.24,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        ior: 1.52,
        reflectivity: 0.88,
        envMapIntensity: 1.28,
      })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(driver.helmetColor),
        roughness: 0.20,
        metalness: 0.26,
        envMapIntensity: 1.08,
      });
  const visorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(driver.visorColor),
    roughness: 0.05,
    metalness: 0.92,
    envMapIntensity: 1.55,
  });
  disposableMaterials.push(paintMat, liveryPlateMat, accentMat, secondaryMat, helmetMat, visorMat);

  const markShadow = (m: THREE.Object3D) => {
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
  };
  // 1. Stepped Venturi Floor, Edge Wings, Vortex Strakes & 5-Strake Rear Diffuser
  // Attached directly to bodyGroup and raised so top (y=0.257) embeds cleanly inside monocoque (0.21-0.22)
  // & sidepod undersides (0.22-0.27) with solid carbon skirt down to y=0.145 (zero floating gap!).
  const floor = new THREE.Mesh(assets.floorGeo, assets.carbonMat);
  floor.position.set(0, 0.245, 0);
  markShadow(floor);
  bodyGroup.add(floor);

  const edgeL = new THREE.Mesh(assets.floorEdgeGeo, assets.carbonGlossMat);
  edgeL.position.set(0.96, 0.205, -0.14);
  const edgeR = new THREE.Mesh(assets.floorEdgeGeo, assets.carbonGlossMat);
  edgeR.position.set(-0.96, 0.205, -0.14);
  bodyGroup.add(edgeL, edgeR);

  const diffuser = new THREE.Mesh(assets.diffuserGeo, assets.carbonMat);
  markShadow(diffuser);
  bodyGroup.add(diffuser);

  // 7-strake fanned expanding rear diffuser + trailing gurney lip for realistic rear aero
  if (isHero) {
    for (let i = -3; i <= 3; i++) {
      const ds = new THREE.Mesh(assets.diffuserStrakeGeo, assets.carbonGlossMat);
      const frac = i / 3;
      ds.position.set(i * 0.155, 0.245 + Math.abs(frac) * 0.018, -2.08);
      ds.rotation.x = 0.28;
      ds.rotation.y = frac * 0.12;
      bodyGroup.add(ds);
    }
    const gurneyLip = new THREE.Mesh(assets.fwSlotBracketGeo, accentMat);
    gurneyLip.scale.set(56, 0.18, 0.45);
    gurneyLip.position.set(0, 0.445, -2.35);
    bodyGroup.add(gurneyLip);

    for (let s = -1; s <= 1; s += 2) {
      const vs = new THREE.Mesh(assets.venturiStrakeGeo, assets.carbonGlossMat);
      vs.position.set(s * 0.62, 0.21, 0.72);
      vs.rotation.y = s * -0.16;
      bodyGroup.add(vs);
      // Diffuser side flick-up winglet
      const dFlick = new THREE.Mesh(assets.fwDiveplaneGeo, assets.carbonGlossMat);
      dFlick.scale.set(0.5, 0.65, 0.85);
      dFlick.position.set(s * 0.59, 0.27, -2.2);
      dFlick.rotation.z = s * 0.35;
      dFlick.rotation.x = 0.24;
      bodyGroup.add(dFlick);
    }
  }

  // 2. Sculpted Lofted Monocoque, Cockpit Recess, Headrest & Nose Cone
  const monocoque = new THREE.Mesh(assets.monocoqueGeo, paintMat);
  markShadow(monocoque);
  bodyGroup.add(monocoque);

  // Recessed open cockpit tub (deeper and wider floor well below wheel/arms for generous steering clearance)
  const cockpitTub = new THREE.Mesh(assets.cockpitTubGeo, assets.carbonMat);
  cockpitTub.scale.set(1.18, 0.34, 1.24);
  cockpitTub.position.set(0, 0.405, 0.44);
  markShadow(cockpitTub);
  bodyGroup.add(cockpitTub);

  const headrest = new THREE.Mesh(assets.headrestGeo, secondaryMat);
  headrest.scale.set(0.98, 0.9, 0.72);
  headrest.position.set(0, 0.70, -0.09);
  markShadow(headrest);
  bodyGroup.add(headrest);

  if (isHero) {
    const alcantaraMat = new THREE.MeshStandardMaterial({
      color: 0x171a20,
      roughness: 0.95,
      metalness: 0.02,
    });
    const aeroScreenMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbe2f8,
      transparent: true,
      opacity: 0.24,
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const trimPanelMat = new THREE.MeshStandardMaterial({
      color: 0x222730,
      roughness: 0.58,
      metalness: 0.35,
    });
    disposableMaterials.push(alcantaraMat, aeroScreenMat, trimPanelMat);

    // Wide sculpted cockpit side coaming walls & padded Alcantara shoulder bolsters
    for (let s = -1; s <= 1; s += 2) {
      const sideWall = new THREE.Mesh(assets.floorEdgeGeo, assets.carbonMat);
      sideWall.scale.set(0.8, 1.75, 0.42);
      sideWall.position.set(s * 0.305, 0.555, 0.34);
      sideWall.rotation.z = s * -0.14;
      markShadow(sideWall);
      bodyGroup.add(sideWall);

      const bolster = new THREE.Mesh(assets.headrestGeo, alcantaraMat);
      bolster.scale.set(0.14, 1.1, 1.15);
      bolster.position.set(s * 0.268, 0.692, 0.04);
      bolster.rotation.y = s * -0.08;
      bodyGroup.add(bolster);

      // Subtle inner cockpit switch / brake-bias dial panel accent
      const panel = new THREE.Mesh(assets.fwSlotBracketGeo, trimPanelMat);
      panel.scale.set(0.82, 0.92, 2.3);
      panel.position.set(s * 0.278, 0.595, 0.45);
      panel.rotation.y = s * -0.06;
      bodyGroup.add(panel);

      // Coaming carbon lip framing the wide cockpit opening
      const lip = new THREE.Mesh(assets.floorEdgeGeo, assets.carbonGlossMat);
      lip.scale.set(0.84, 0.24, 0.38);
      lip.position.set(s * 0.296, 0.665, 0.40);
      lip.rotation.z = s * -0.1;
      bodyGroup.add(lip);
    }

    // Forward dash bulkhead pushed well ahead and lowered for wide open space around the steering wheel
    const dashBulkhead = new THREE.Mesh(assets.cockpitTubGeo, alcantaraMat);
    dashBulkhead.scale.set(1.0, 0.86, 0.085);
    dashBulkhead.position.set(0, 0.52, 0.92);
    dashBulkhead.rotation.x = 0.14;
    markShadow(dashBulkhead);
    bodyGroup.add(dashBulkhead);

    // Subtle carbon nose cowling brow + translucent curved aero windscreen lip ahead of the wheel gap
    const cowlingBrow = new THREE.Mesh(assets.headrestGeo, assets.carbonGlossMat);
    cowlingBrow.scale.set(0.96, 0.24, 0.38);
    cowlingBrow.position.set(0, 0.635, 0.905);
    cowlingBrow.rotation.x = -0.12;
    bodyGroup.add(cowlingBrow);

    const aeroScreen = new THREE.Mesh(assets.sidepodLiveryPlateGeo, aeroScreenMat);
    aeroScreen.scale.set(0.31, 0.18, 1.0);
    aeroScreen.position.set(0, 0.668, 0.875);
    aeroScreen.rotation.x = -0.78;
    bodyGroup.add(aeroScreen);
  }

  const nose = new THREE.Mesh(assets.noseGeo, paintMat);
  markShadow(nose);
  bodyGroup.add(nose);

  const noseTip = new THREE.Mesh(assets.noseTipGeo, accentMat);
  markShadow(noseTip);
  bodyGroup.add(noseTip);

  // Subtle nose-mounted onboard FIA camera pods & cooling duct inlet
  for (let s = -1; s <= 1; s += 2) {
    const camPod = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonGlossMat);
    camPod.scale.set(2.4, 0.32, 1.8);
    camPod.position.set(s * 0.145, 0.275, 2.08);
    camPod.rotation.y = s * -0.06;
    camPod.rotation.z = s * -0.18;
    bodyGroup.add(camPod);
  }
  const noseDuct = new THREE.Mesh(assets.intakeDarkGeo, assets.carbonMat);
  noseDuct.scale.set(0.19, 0.20, 0.30);
  noseDuct.position.set(0, 0.174, 2.89);
  bodyGroup.add(noseDuct);

  if (isHero) {
    const pitot = new THREE.Mesh(assets.pitotGeo, assets.titaniumMat);
    pitot.position.set(0, 0.56, 1.44);
    bodyGroup.add(pitot);
  }

  // 3. Sculpted Ground-Effect Downwash Sidepods + Dedicated Side Livery Decals
  const sidepodL = new THREE.Mesh(assets.sidepodLGeo, paintMat);
  const sidepodR = new THREE.Mesh(assets.sidepodRGeo, paintMat);
  markShadow(sidepodL);
  markShadow(sidepodR);
  bodyGroup.add(sidepodL, sidepodR);

  // Clean UV-correct livery plates flush on outer sidepod flanks only
  const liveryL = new THREE.Mesh(assets.sidepodLiveryPlateGeo, liveryPlateMat);
  liveryL.position.set(0.92, 0.43, -0.06);
  liveryL.rotation.y = Math.PI / 2 - 0.08;
  liveryL.rotation.x = -0.05;
  const liveryR = new THREE.Mesh(assets.sidepodLiveryPlateGeo, liveryPlateMat);
  liveryR.position.set(-0.92, 0.43, -0.06);
  liveryR.rotation.y = -Math.PI / 2 + 0.08;
  liveryR.rotation.x = -0.05;
  bodyGroup.add(liveryL, liveryR);

  // Sidepod radiator intake frames, dark recessed mouths, upper brow vane & cooling gill louvers
  for (let s = -1; s <= 1; s += 2) {
    const frame = new THREE.Mesh(assets.intakeFrameGeo, secondaryMat);
    frame.position.set(s * 0.59, 0.505, 0.82);
    frame.rotation.y = s * -0.09;
    const hole = new THREE.Mesh(assets.intakeDarkGeo, assets.carbonMat);
    hole.position.set(s * 0.59, 0.495, 0.84);
    hole.rotation.y = s * -0.09;
    bodyGroup.add(frame, hole);

    // Subtle carbon intake overbite brow for modern F1 shark-mouth silhouette
    const brow = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonGlossMat);
    brow.scale.set(28, 0.22, 4.2);
    brow.position.set(s * 0.59, 0.59, 0.83);
    brow.rotation.y = s * -0.09;
    bodyGroup.add(brow);

    if (isHero) {
      // Sculpted sidepod cooling louvers & floor-edge winglet strakes
      for (let g = 0; g < 6; g++) {
        const louver = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonMat);
        louver.scale.set(10.5, 0.14, 1.35);
        louver.position.set(s * 0.52, 0.605 - g * 0.008, 0.28 - g * 0.16);
        louver.rotation.z = s * -0.26;
        louver.rotation.x = 0.14;
        bodyGroup.add(louver);
      }
      const floorWing = new THREE.Mesh(assets.floorEdgeGeo, accentMat);
      floorWing.scale.set(1.25, 0.35, 0.42);
      floorWing.position.set(s * 0.99, 0.195, -0.58);
      bodyGroup.add(floorWing);

      // Front-wheel eyebrow wake deflectors
      const wheelBrow = new THREE.Mesh(assets.fwDiveplaneGeo, assets.carbonGlossMat);
      wheelBrow.scale.set(0.55, 0.65, 1.45);
      wheelBrow.position.set(s * 0.72, 0.58, 1.66);
      wheelBrow.rotation.z = s * 0.32;
      wheelBrow.rotation.x = 0.12;
      bodyGroup.add(wheelBrow);
    }
  }

  // 4. Sculpted Engine Cover, Airbox Roll Hoop, T-Cam Pod & Swept Shark Fin
  const engineCover = new THREE.Mesh(assets.engineCoverGeo, paintMat);
  markShadow(engineCover);
  bodyGroup.add(engineCover);

  const airbox = new THREE.Mesh(assets.airboxGeo, secondaryMat);
  markShadow(airbox);
  bodyGroup.add(airbox);

  const airboxHole = new THREE.Mesh(assets.airboxHoleGeo, assets.carbonMat);
  airboxHole.position.set(0, 0.94, 0.0);
  bodyGroup.add(airboxHole);

  const tCam = new THREE.Mesh(assets.tCamGeo, isPlayer ? accentMat : assets.carbonMat);
  tCam.position.set(0, 1.12, -0.14);
  bodyGroup.add(tCam);
  if (isHero) {
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      emissive: 0x1e3a5f,
      emissiveIntensity: 0.25,
      roughness: 0.04,
      metalness: 0.96,
    });
    disposableMaterials.push(lensMat);
    for (let s = -1; s <= 1; s += 2) {
      const lens = new THREE.Mesh(assets.tCamLensGeo, lensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(s * 0.135, 1.12, -0.075);
      bodyGroup.add(lens);
    }
  }

  const sharkFin = new THREE.Mesh(assets.sharkFinGeo, accentMat);
  sharkFin.position.set(0, 0.82, -1.12);
  bodyGroup.add(sharkFin);

  // 5. Modern 4-Element Swept Wavy F1 Front Wing + Nose Pylons + Slot Separators + Outwash Endplates
  const fwMain = new THREE.Mesh(assets.fwMainGeo, assets.carbonMat);
  fwMain.position.set(0, 0.132, 2.82);
  markShadow(fwMain);
  bodyGroup.add(fwMain);

  const fwFlap1 = new THREE.Mesh(assets.fwFlap1Geo, paintMat);
  fwFlap1.position.set(0, 0.168, 2.61);
  markShadow(fwFlap1);
  const fwFlap2 = new THREE.Mesh(assets.fwFlap2Geo, paintMat);
  fwFlap2.position.set(0, 0.214, 2.43);
  markShadow(fwFlap2);
  const fwFlap3 = new THREE.Mesh(assets.fwFlap3Geo, accentMat);
  fwFlap3.position.set(0, 0.264, 2.27);
  markShadow(fwFlap3);
  bodyGroup.add(fwFlap1, fwFlap2, fwFlap3);

  // Sculpted twin nose-to-mainplane pylons tucked smoothly beneath the rounded duckbill tip
  for (let s = -1; s <= 1; s += 2) {
    const fwPylon = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonGlossMat);
    fwPylon.scale.set(0.65, 1.1, 2.6);
    fwPylon.position.set(s * 0.068, 0.16, 2.74);
    fwPylon.rotation.z = s * 0.14;
    bodyGroup.add(fwPylon);
  }

  // Visible titanium slot-gap separator brackets linking the 4 curved elements
  if (isHero) {
    for (const bx of [-0.76, -0.52, -0.28, 0.28, 0.52, 0.76]) {
      const br = new THREE.Mesh(assets.fwSlotBracketGeo, assets.titaniumMat);
      br.scale.set(0.55, 1.25, 1.4);
      const zCurve = -0.25 * Math.pow(Math.abs(bx) / 0.98, 1.48);
      br.position.set(bx, 0.21, 2.52 + zCurve);
      br.rotation.x = 0.22;
      bodyGroup.add(br);
    }
  }

  for (let s = -1; s <= 1; s += 2) {
    const ep = new THREE.Mesh(assets.fwEndplateGeo, accentMat);
    ep.position.set(s * 0.995, 0.268, 2.48);
    ep.rotation.y = s * -0.075;
    ep.rotation.z = s * -0.18;
    markShadow(ep);
    bodyGroup.add(ep);
    if (isHero) {
      // Slim swept upper outwash diveplane
      const dive = new THREE.Mesh(assets.fwDiveplaneGeo, assets.carbonGlossMat);
      dive.scale.set(0.72, 0.58, 1.04);
      dive.position.set(s * 0.99, 0.252, 2.50);
      dive.rotation.x = 0.22;
      dive.rotation.y = s * -0.11;
      bodyGroup.add(dive);
      // Slim lower curved footplate outwash strake
      const foot = new THREE.Mesh(assets.fwDiveplaneGeo, assets.carbonMat);
      foot.scale.set(0.80, 0.36, 1.12);
      foot.position.set(s * 1.01, 0.145, 2.49);
      foot.rotation.y = s * -0.12;
      bodyGroup.add(foot);
      // Subtle inboard vortex trim fin
      const trim = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonGlossMat);
      trim.scale.set(0.32, 0.52, 2.2);
      trim.position.set(s * 0.89, 0.18, 2.44);
      trim.rotation.y = s * -0.16;
      bodyGroup.add(trim);
    }
  }

  // 6. Curved Spoon Rear Wing + Twin Swan-Neck Pylons + Dual Beam Wing + Hinged DRS Flap
  for (let s = -1; s <= 1; s += 2) {
    const py = new THREE.Mesh(assets.rwPylonGeo, assets.carbonMat);
    py.position.set(s * 0.105, 0.64, -2.06);
    bodyGroup.add(py);
  }
  const beamWingUpper = new THREE.Mesh(assets.beamWingGeo, assets.carbonGlossMat);
  beamWingUpper.position.set(0, 0.48, -2.2);
  beamWingUpper.rotation.x = 0.18;
  bodyGroup.add(beamWingUpper);

  const beamWingLower = new THREE.Mesh(assets.beamWingGeo, assets.carbonMat);
  beamWingLower.position.set(0, 0.39, -2.08);
  beamWingLower.scale.set(0.95, 0.85, 0.9);
  beamWingLower.rotation.x = 0.26;
  bodyGroup.add(beamWingLower);

  const rwMain = new THREE.Mesh(assets.rwMainGeo, paintMat);
  rwMain.position.set(0, 0.88, -2.2);
  markShadow(rwMain);
  bodyGroup.add(rwMain);

  // TRUE trailing-edge DRS hinge group so curved flap opens cleanly without clipping slot gap
  const drsHinge = new THREE.Group();
  drsHinge.position.set(0, 1.045, -2.35);
  drsHinge.rotation.x = 0.34;
  const drsFlapMesh = new THREE.Mesh(assets.drsFlapGeo, accentMat);
  drsFlapMesh.position.set(0, 0, 0.105);
  markShadow(drsFlapMesh);
  drsHinge.add(drsFlapMesh);
  bodyGroup.add(drsHinge);

  const actuator = new THREE.Mesh(assets.drsActuatorGeo, assets.titaniumMat);
  actuator.position.set(0, 1.005, -2.25);
  bodyGroup.add(actuator);

  for (let s = -1; s <= 1; s += 2) {
    const rwEp = new THREE.Mesh(assets.rwEndplateGeo, secondaryMat);
    rwEp.position.set(s * 0.552, 0.88, -2.22);
    markShadow(rwEp);
    bodyGroup.add(rwEp);
    if (isHero) {
      const rwTrim = new THREE.Mesh(assets.fwSlotBracketGeo, accentMat);
      rwTrim.scale.set(1.8, 0.32, 10.6);
      rwTrim.position.set(s * 0.562, 1.1, -2.22);
      rwTrim.rotation.x = 0.08;
      bodyGroup.add(rwTrim);
      // Lower rear-wing cooling gill edge strake
      const gill = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonGlossMat);
      gill.scale.set(1.5, 0.25, 7.2);
      gill.position.set(s * 0.56, 0.78, -2.22);
      gill.rotation.x = 0.18;
      bodyGroup.add(gill);
    }
  }

  // 7. Rear Rain / ERS Strobe Light & Titanium Exhaust + Wastegates
  const rearLightMat = new THREE.MeshBasicMaterial({color: 0x3a0808});
  disposableMaterials.push(rearLightMat);
  const rearLight = new THREE.Mesh(assets.rearLightGeo, rearLightMat);
  rearLight.position.set(0, 0.36, -2.3);
  bodyGroup.add(rearLight);

  const exhaust = new THREE.Mesh(assets.exhaustGeo, assets.titaniumMat);
  exhaust.position.set(0, 0.45, -2.08);
  bodyGroup.add(exhaust);
  if (isHero) {
    for (let s = -1; s <= 1; s += 2) {
      const wg = new THREE.Mesh(assets.wastegateGeo, assets.darkMetalMat);
      wg.position.set(s * 0.088, 0.43, -2.06);
      bodyGroup.add(wg);
    }
  }

  // 8. Real Y-Shaped Sculpted 3D F1 Halo (TubeGeometry!)
  const haloCenter = new THREE.Mesh(assets.haloCenterGeo, assets.carbonGlossMat);
  const haloL = new THREE.Mesh(assets.haloLeftGeo, assets.carbonGlossMat);
  const haloR = new THREE.Mesh(assets.haloRightGeo, assets.carbonGlossMat);
  markShadow(haloCenter);
  markShadow(haloL);
  markShadow(haloR);
  bodyGroup.add(haloCenter, haloL, haloR);

  // 9. Driver HANS Collar, Sculpted Helmet, Curved Reflective Visor & Aero Winglet
  const hans = new THREE.Mesh(assets.hansGeo, secondaryMat);
  hans.rotation.x = Math.PI / 2 - 0.15;
  hans.rotation.z = -Math.PI * 0.125;
  hans.position.set(0, 0.66, 0.14);
  bodyGroup.add(hans);

  const helmet = new THREE.Mesh(assets.helmetGeo, helmetMat);
  helmet.position.set(0, 0.77, 0.16);
  helmet.scale.set(0.96, 1.0, 1.08);
  markShadow(helmet);
  bodyGroup.add(helmet);

  const visor = new THREE.Mesh(assets.visorGeo, visorMat);
  visor.position.set(0, 0.77, 0.172);
  visor.rotation.y = 0; // Facing +Z
  bodyGroup.add(visor);

  if (isHero) {
    const hAero = new THREE.Mesh(assets.helmetAeroGeo, accentMat);
    hAero.position.set(0, 0.88, 0.09);
    bodyGroup.add(hAero);

    const suitMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(team.secondaryColor),
      roughness: 0.78,
      metalness: 0.06,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(team.accentColor),
      roughness: 0.72,
      metalness: 0.08,
    });
    disposableMaterials.push(suitMat, gloveMat);

    const shoulders = new THREE.Mesh(assets.shoulderGeo, suitMat);
    shoulders.scale.set(1.08, 0.82, 0.86);
    shoulders.position.set(0, 0.50, 0.14);
    bodyGroup.add(shoulders);

    for (let s = -1; s <= 1; s += 2) {
      const belt = new THREE.Mesh(assets.beltGeo, gloveMat);
      belt.position.set(s * 0.095, 0.565, 0.17);
      belt.rotation.x = 0.28;
      bodyGroup.add(belt);

      // Keep upper forearms wide and low along the widened cockpit walls for open space around the wheel
      const arm = new THREE.Mesh(assets.armSleeveGeo, suitMat);
      arm.scale.set(0.84, 0.9, 0.86);
      arm.position.set(s * 0.228, 0.535, 0.35);
      arm.rotation.x = Math.PI / 2 - 0.16;
      arm.rotation.z = s * -0.14;
      bodyGroup.add(arm);
    }
  }

  // 10. Sculpted Suspension Wishbones, Pushrods & Side Mirrors
  for (let s = -1; s <= 1; s += 2) {
    const fUp = new THREE.Mesh(assets.armFrontUpperGeo, assets.carbonMat);
    fUp.position.set(s * 0.56, 0.42, 1.62);
    fUp.rotation.z = s * -0.08;
    const fLo = new THREE.Mesh(assets.armFrontLowerGeo, assets.carbonMat);
    fLo.position.set(s * 0.56, 0.25, 1.66);
    fLo.rotation.z = s * 0.05;
    const fPush = new THREE.Mesh(assets.pullrodGeo, assets.darkMetalMat);
    fPush.position.set(s * 0.52, 0.35, 1.6);
    fPush.rotation.z = s * -0.34;
    const rUp = new THREE.Mesh(assets.armRearGeo, assets.carbonMat);
    rUp.position.set(s * 0.56, 0.42, -1.64);
    rUp.rotation.z = s * -0.06;
    const rLo = new THREE.Mesh(assets.armRearGeo, assets.carbonMat);
    rLo.position.set(s * 0.56, 0.25, -1.68);
    rLo.rotation.z = s * 0.04;
    bodyGroup.add(fUp, fLo, fPush, rUp, rLo);

    const mirror = new THREE.Mesh(assets.mirrorGeo, paintMat);
    mirror.position.set(s * 0.54, 0.66, 0.72);
    const stay = new THREE.Mesh(assets.mirrorStayGeo, assets.carbonMat);
    stay.position.set(s * 0.44, 0.64, 0.72);
    stay.rotation.z = s * 0.16;
    bodyGroup.add(mirror, stay);
  }

  // 11. Multi-Part F1 Wheel Assemblies (Lathed rounded slicks, sidewalls, aero rim covers & center-lock nuts!)
  const sidewallMatBase = assets.tireSidewallByCompound[compound];
  const sidewallMeshes: THREE.Mesh[] = [];

  const assembleWheel = (
    tireGeo: THREE.BufferGeometry,
    rimGeo: THREE.CylinderGeometry,
    coverRingGeo: THREE.TorusGeometry,
    sidewallGeo: THREE.RingGeometry,
    width: number,
    isLeft: boolean,
  ): THREE.Mesh => {
    const tireMesh = new THREE.Mesh(tireGeo, assets.tireTreadMat);
    markShadow(tireMesh);

    const rim = new THREE.Mesh(rimGeo, assets.wheelCoverMat);
    tireMesh.add(rim);

    const sgn = isLeft ? 1 : -1;
    const ring = new THREE.Mesh(coverRingGeo, assets.darkMetalMat);
    ring.position.set(sgn * (width * 0.46), 0, 0);
    tireMesh.add(ring);

    const nut = new THREE.Mesh(assets.wheelNutGeo, isLeft ? assets.nutLeftMat : assets.nutRightMat);
    nut.position.set(sgn * (width * 0.49), 0, 0);
    tireMesh.add(nut);

    // Outer & inner compound-striped sidewall rings
    const outerSw = new THREE.Mesh(sidewallGeo, sidewallMatBase);
    outerSw.rotation.y = isLeft ? Math.PI / 2 : -Math.PI / 2;
    outerSw.position.set(sgn * (width * 0.485), 0, 0);
    tireMesh.add(outerSw);
    sidewallMeshes.push(outerSw);

    const innerSw = new THREE.Mesh(sidewallGeo, sidewallMatBase);
    innerSw.rotation.y = isLeft ? -Math.PI / 2 : Math.PI / 2;
    innerSw.position.set(-sgn * (width * 0.475), 0, 0);
    tireMesh.add(innerSw);
    sidewallMeshes.push(innerSw);

    return tireMesh;
  };

  const flPivot = new THREE.Group();
  flPivot.position.set(0.92, 0.36, 1.66);
  const frPivot = new THREE.Group();
  frPivot.position.set(-0.92, 0.36, 1.66);
  root.add(flPivot, frPivot);

  const flWheel = assembleWheel(
    assets.frontWheelGeo,
    assets.wheelRimDiscFGeo,
    assets.wheelCoverRingFGeo,
    assets.sidewallDiscFGeo,
    0.33,
    true,
  );
  const frWheel = assembleWheel(
    assets.frontWheelGeo,
    assets.wheelRimDiscFGeo,
    assets.wheelCoverRingFGeo,
    assets.sidewallDiscFGeo,
    0.33,
    false,
  );
  flPivot.add(flWheel);
  frPivot.add(frWheel);

  const rlWheel = assembleWheel(
    assets.rearWheelGeo,
    assets.wheelRimDiscRGeo,
    assets.wheelCoverRingRGeo,
    assets.sidewallDiscRGeo,
    0.42,
    true,
  );
  rlWheel.position.set(0.94, 0.365, -1.66);
  const rrWheel = assembleWheel(
    assets.rearWheelGeo,
    assets.wheelRimDiscRGeo,
    assets.wheelCoverRingRGeo,
    assets.sidewallDiscRGeo,
    0.42,
    false,
  );
  rrWheel.position.set(-0.94, 0.365, -1.66);
  root.add(rlWheel, rrWheel);

  // Brake ducts, calipers & glowing ventilated carbon brake discs (hero/player cars)
  const makeDiscMat = () => {
    const m = new THREE.MeshStandardMaterial({
      color: assets.brakeDiscTex ? 0xffffff : 0x383d47,
      map: assets.brakeDiscTex,
      emissive: 0xff3b00,
      emissiveIntensity: 0,
      roughness: 0.42,
      metalness: 0.85,
    });
    disposableMaterials.push(m);
    return m;
  };
  const dFL = new THREE.Mesh(assets.discGeo, makeDiscMat());
  dFL.position.set(-0.14, 0, 0);
  const dFR = new THREE.Mesh(assets.discGeo, makeDiscMat());
  dFR.position.set(0.14, 0, 0);
  const dRL = new THREE.Mesh(assets.discGeo, makeDiscMat());
  dRL.position.set(0.75, 0.365, -1.66);
  const dRR = new THREE.Mesh(assets.discGeo, makeDiscMat());
  dRR.position.set(-0.75, 0.365, -1.66);

  if (isHero) {
    flPivot.add(dFL);
    frPivot.add(dFR);
    root.add(dRL, dRR);

    const ductFL = new THREE.Mesh(assets.brakeDuctGeo, assets.carbonMat);
    ductFL.position.set(-0.18, 0, 0);
    const ductFR = new THREE.Mesh(assets.brakeDuctGeo, assets.carbonMat);
    ductFR.position.set(0.18, 0, 0);
    flPivot.add(ductFL);
    frPivot.add(ductFR);

    const calFL = new THREE.Mesh(assets.caliperGeo, assets.caliperMat);
    calFL.position.set(-0.14, 0.04, -0.14);
    const calFR = new THREE.Mesh(assets.caliperGeo, assets.caliperMat);
    calFR.position.set(0.14, 0.04, -0.14);
    flPivot.add(calFL);
    frPivot.add(calFR);
  }
  const brakeDiscs: [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh] = [dFL, dFR, dRL, dRR];

  // 12. Detailed Sculpted Butterfly F1 Steering Wheel & Quick-Release Column (Hero / Player cockpit)
  let steeringWheelGroup: THREE.Group | null = null;
  let steeringScreen: SteeringWheelScreen | null = null;
  if (isHero) {
    // Extended machined titanium steering column + anodized quick-release collar spanning the wide cockpit gap
    const colGeo = new THREE.CylinderGeometry(0.019, 0.023, 0.40, 16);
    disposableGeometries.push(colGeo);
    const colMat = assets.titaniumMat;
    const column = new THREE.Mesh(colGeo, colMat);
    column.rotation.x = Math.PI / 2 - 0.16;
    column.position.set(0, 0.592, 0.712);
    bodyGroup.add(column);

    const collarGeo = new THREE.CylinderGeometry(0.029, 0.029, 0.032, 16);
    disposableGeometries.push(collarGeo);
    const collar = new THREE.Mesh(collarGeo, accentMat);
    collar.rotation.x = Math.PI / 2 - 0.16;
    collar.position.set(0, 0.618, 0.558);
    bodyGroup.add(collar);

    steeringWheelGroup = new THREE.Group();
    steeringWheelGroup.position.set(0, 0.625, 0.515);
    steeringWheelGroup.rotation.x = -0.22;
    steeringWheelGroup.scale.set(0.88, 0.88, 1.0);

    const yoke = new THREE.Mesh(assets.wheelYokeGeo, assets.carbonGlossMat);
    markShadow(yoke);
    steeringWheelGroup.add(yoke);

    const gripMat = new THREE.MeshStandardMaterial({
      color: 0x15181e,
      roughness: 0.94,
      metalness: 0.03,
    });
    const dialBezelMat = new THREE.MeshStandardMaterial({
      color: 0xb8c0cc,
      roughness: 0.24,
      metalness: 0.88,
    });
    const gloveRimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(team.accentColor),
      roughness: 0.78,
      metalness: 0.05,
    });
    disposableMaterials.push(gripMat, dialBezelMat, gloveRimMat);

    // Ergonomic Alcantara side grips + subtle thumb marker bands
    for (let s = -1; s <= 1; s += 2) {
      const grip = new THREE.Mesh(assets.wheelGripGeo, gripMat);
      grip.position.set(s * 0.148, -0.004, 0);
      grip.rotation.z = s * 0.08;
      steeringWheelGroup.add(grip);

      const stripe = new THREE.Mesh(assets.wheelGripGeo, accentMat);
      stripe.scale.set(1.08, 0.12, 1.08);
      stripe.position.set(s * 0.146, 0.032, 0);
      stripe.rotation.z = s * 0.08;
      steeringWheelGroup.add(stripe);

      // Subtle race glove wrapped cleanly around outer rim so it turns WITH the wheel
      const glove = new THREE.Mesh(assets.gloveGeo, gloveRimMat);
      glove.scale.set(0.76, 1.02, 0.92);
      glove.position.set(s * 0.162, -0.008, -0.008);
      steeringWheelGroup.add(glove);

      // Upper gear shift paddle + lower clutch paddle
      const shiftPaddle = new THREE.Mesh(assets.wheelPaddleGeo, assets.titaniumMat);
      shiftPaddle.position.set(s * 0.096, 0.022, 0.026);
      steeringWheelGroup.add(shiftPaddle);

      const clutchPaddle = new THREE.Mesh(assets.wheelPaddleGeo, assets.carbonMat);
      clutchPaddle.scale.set(0.82, 0.78, 1.0);
      clutchPaddle.position.set(s * 0.082, -0.032, 0.026);
      steeringWheelGroup.add(clutchPaddle);
    }

    const brow = new THREE.Mesh(assets.wheelBrowGeo, accentMat);
    brow.position.set(0, 0.072, -0.003);
    steeringWheelGroup.add(brow);

    // Thin carbon bezel framing the crisp live OLED telemetry screen
    const bezel = new THREE.Mesh(assets.wheelBrowGeo, assets.carbonMat);
    bezel.scale.set(0.95, 4.1, 0.8);
    bezel.position.set(0, 0.019, -0.011);
    steeringWheelGroup.add(bezel);

    steeringScreen = new SteeringWheelScreen(assets.maxAnisotropy);
    const screenMat = new THREE.MeshBasicMaterial({ map: steeringScreen.texture });
    disposableMaterials.push(screenMat);
    const screenGeo = new THREE.PlaneGeometry(0.155, 0.074);
    disposableGeometries.push(screenGeo);
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 0.019, -0.018);
    screenMesh.rotation.y = Math.PI;
    steeringWheelGroup.add(screenMesh);

    const addBtn = (x: number, y: number, colorHex: number, r = 0.008) => {
      const bm = new THREE.MeshBasicMaterial({ color: colorHex });
      const bg = new THREE.CylinderGeometry(r, r, 0.012, 10);
      disposableMaterials.push(bm);
      disposableGeometries.push(bg);
      const m = new THREE.Mesh(bg, bm);
      m.rotation.x = Math.PI / 2;
      m.position.set(x, y, -0.018);
      steeringWheelGroup!.add(m);
    };
    const addRotary = (x: number, y: number, colorHex: number) => {
      const rg = new THREE.CylinderGeometry(0.0135, 0.0135, 0.01, 14);
      disposableGeometries.push(rg);
      const ring = new THREE.Mesh(rg, dialBezelMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, y, -0.016);
      steeringWheelGroup!.add(ring);
      addBtn(x, y, colorHex, 0.009);
    };

    addBtn(0.106, 0.036, 0x22c55e, 0.0072); // DRS
    addBtn(-0.106, 0.036, 0xf59e0b, 0.0072); // PIT
    addBtn(0.108, 0.002, 0x38bdf8, 0.0068); // ERS
    addBtn(-0.108, 0.002, 0xe10600, 0.0068); // Overtake
    addRotary(0.052, -0.04, 0xe10600); // BBAL
    addRotary(0.0, -0.038, 0xfacc15); // STRAT
    addRotary(-0.052, -0.04, 0x06b6d4); // DIFF

    bodyGroup.add(steeringWheelGroup);
  }

  const wheels: [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh] = [
    flWheel,
    frWheel,
    rlWheel,
    rrWheel,
  ];

  let currentCompound: TireCompound = compound;
  const setTireCompound = (newCompound: TireCompound) => {
    if (newCompound === currentCompound) return;
    currentCompound = newCompound;
    const swMat = assets.tireSidewallByCompound[newCompound];
    for (let i = 0; i < sidewallMeshes.length; i++) {
      sidewallMeshes[i].material = swMat;
    }
  };

  let lastGlow = 0;
  let strobeTimer = 0;

  const updateVisuals = (
    steerAngle: number,
    wheelSpin: number,
    pitch: number,
    roll: number,
    drsOpen: boolean,
    brakeIntensity: number,
    harvestFlash: boolean,
    gear: number,
    speedKmh: number,
    rpmRatio: number,
    pitLimiter: boolean,
    dt = 1 / 60,
  ) => {
    flPivot.rotation.y = steerAngle;
    frPivot.rotation.y = steerAngle;

    flWheel.rotation.x = wheelSpin;
    frWheel.rotation.x = wheelSpin;
    rlWheel.rotation.x = wheelSpin;
    rrWheel.rotation.x = wheelSpin;

    bodyGroup.rotation.x = pitch;
    bodyGroup.rotation.z = roll;

    // Frame-rate independent DRS trailing-edge hinge rotation
    const targetDrsRot = drsOpen ? -0.04 : 0.34;
    const drsK = 1 - Math.exp(-16 * Math.min(0.05, dt));
    drsHinge.rotation.x += (targetDrsRot - drsHinge.rotation.x) * drsK;

    // Glowing carbon brake discs on hero car
    if (isHero) {
      const glow =
        brakeIntensity > 0.2 && speedKmh > 55
          ? Math.min(2.6, (brakeIntensity - 0.12) * 2.8)
          : 0;
      if (Math.abs(glow - lastGlow) > 0.03) {
        lastGlow = glow;
        for (let i = 0; i < 4; i++) {
          (brakeDiscs[i].material as THREE.MeshStandardMaterial).emissiveIntensity = glow;
        }
      }
    }

    // Authentic rapid-strobe ERS harvest / rain light
    strobeTimer += dt;
    const strobeOn = Math.floor(strobeTimer * 10) % 2 === 0;
    if (brakeIntensity > 0.35) {
      rearLightMat.color.setHex(0xff1a1a);
    } else if ((harvestFlash || pitLimiter) && strobeOn) {
      rearLightMat.color.setHex(0xff1a1a);
    } else {
      rearLightMat.color.setHex(0x3a0808);
    }

    // Player steering wheel turns in exact correct direction (+Z facing driver => -steerAngle)
    if (steeringWheelGroup) {
      steeringWheelGroup.rotation.z = Math.max(-1.45, Math.min(1.45, -steerAngle * 3.85));
    }
    if (steeringScreen) {
      steeringScreen.update(gear, speedKmh, rpmRatio, drsOpen, pitLimiter);
    }
  };

  const dispose = () => {
    steeringScreen?.dispose();
    for (const g of disposableGeometries) g.dispose();
    for (const m of disposableMaterials) m.dispose();
    for (const t of disposableTextures) t.dispose();
  };

  return {
    root,
    bodyGroup,
    frontLeftPivot: flPivot,
    frontRightPivot: frPivot,
    wheels,
    brakeDiscs,
    drsFlap: drsHinge,
    rearLightMat,
    steeringWheelGroup,
    steeringScreen,
    tireSidewallMats: Object.values(assets.tireSidewallByCompound),
    setTireCompound,
    updateVisuals,
    dispose,
  };
}

