import * as THREE from 'three';
import {createAlcantaraTexture, createTeamLiveryTexture, SteeringWheelScreen} from './textures';
import {
  createRB22InstanceFromGltf,
  DRS_OPEN_ANGLE_RAD,
  getCachedRB22,
  preloadRB22Model,
  type RB22CarInstance,
} from './rb22ModelLoader';
import type {CarDetailLevel, DriverInfo, TeamInfo, TireCompound} from './types';

// Begin downloading the rigged RB22 GLB immediately on boot
if (typeof window !== 'undefined') {
  void preloadRB22Model();
}

export interface DamagePartRef {
  mesh: THREE.Object3D;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
}

export interface CarDamageParts {
  noseTip?: DamagePartRef;
  fwFlapUpper?: DamagePartRef;
  fwEndplateL?: DamagePartRef;
  fwEndplateR?: DamagePartRef;
  rwEndplateL?: DamagePartRef;
  rwEndplateR?: DamagePartRef;
  list: DamagePartRef[];
}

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
  driverHeadGroup: THREE.Group;
  sideMirrorGlassMeshes: THREE.Mesh[];
  tireSidewallMats: THREE.MeshStandardMaterial[];
  damageParts?: CarDamageParts;
  setTireCompound: (compound: TireCompound) => void;
  setGhostTransparency: (enabled: boolean, opacity?: number) => void;
  setLodProxy: (useProxy: boolean) => void;
  setInteriorVisible: (visible: boolean) => void;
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
    ersCharge?: number,
    redlineFlash?: boolean,
    deltaMs?: number | null,
    isDecelerating?: boolean,
  ) => void;
  dispose: () => void;
}

// Shared ultra-lightweight F1 LOD proxy geometries (<450 tris total per car, reused across all AI cars)
interface ProxyGeos {
  nose: THREE.BoxGeometry;
  tub: THREE.BoxGeometry;
  sidepods: THREE.BoxGeometry;
  floor: THREE.BoxGeometry;
  airbox: THREE.BoxGeometry;
  frontWing: THREE.BoxGeometry;
  rearWing: THREE.BoxGeometry;
  rearEndplate: THREE.BoxGeometry;
  halo: THREE.TorusGeometry;
  wheelF: THREE.CylinderGeometry;
  wheelR: THREE.CylinderGeometry;
  helmet: THREE.SphereGeometry;
}
let sharedProxyGeos: ProxyGeos | null = null;
function getSharedProxyGeos(): ProxyGeos {
  if (!sharedProxyGeos) {
    const wheelF = new THREE.CylinderGeometry(0.35, 0.35, 0.33, 8);
    wheelF.rotateZ(Math.PI / 2);
    const wheelR = new THREE.CylinderGeometry(0.355, 0.355, 0.42, 8);
    wheelR.rotateZ(Math.PI / 2);
    sharedProxyGeos = {
      nose: new THREE.BoxGeometry(0.42, 0.22, 1.85),
      tub: new THREE.BoxGeometry(0.66, 0.42, 2.35),
      sidepods: new THREE.BoxGeometry(1.42, 0.34, 2.05),
      floor: new THREE.BoxGeometry(1.94, 0.06, 3.65),
      airbox: new THREE.BoxGeometry(0.28, 0.38, 1.55),
      frontWing: new THREE.BoxGeometry(1.92, 0.08, 0.46),
      rearWing: new THREE.BoxGeometry(1.04, 0.28, 0.28),
      rearEndplate: new THREE.BoxGeometry(0.05, 0.46, 0.44),
      halo: new THREE.TorusGeometry(0.26, 0.032, 4, 8, Math.PI),
      wheelF,
      wheelR,
      helmet: new THREE.SphereGeometry(0.145, 6, 5),
    };
  }
  return sharedProxyGeos;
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
  // Modern 2026-spec extended forward side-quarter with deep undercut & downwash ramp
  const s = sideSign;
  return createLoftedGeometry(
    [
      {z: -1.52, cx: s * 0.20, cy: 0.27, rx: 0.065, ryTop: 0.08, ryBot: 0.055, expTop: 2.0, expBot: 2.6},
      {z: -1.04, cx: s * 0.37, cy: 0.33, rx: 0.18, ryTop: 0.135, ryBot: 0.09, expTop: 2.3, expBot: 3.1, skewX: -s * 0.05},
      {z: -0.50, cx: s * 0.56, cy: 0.405, rx: 0.31, ryTop: 0.19, ryBot: 0.132, expTop: 2.7, expBot: 3.5, skewX: -s * 0.08},
      {z: 0.08, cx: s * 0.655, cy: 0.45, rx: 0.34, ryTop: 0.20, ryBot: 0.148, expTop: 3.0, expBot: 3.6, skewX: -s * 0.09},
      {z: 0.64, cx: s * 0.645, cy: 0.475, rx: 0.315, ryTop: 0.19, ryBot: 0.155, expTop: 3.2, expBot: 3.6, skewX: -s * 0.075},
      {z: 0.98, cx: s * 0.605, cy: 0.488, rx: 0.275, ryTop: 0.158, ryBot: 0.135, expTop: 3.4, expBot: 3.6, skewX: -s * 0.05},
      {z: 1.18, cx: s * 0.545, cy: 0.495, rx: 0.225, ryTop: 0.125, ryBot: 0.105, expTop: 3.4, expBot: 3.5, skewX: -s * 0.03},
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
  carbonNormalTex?: THREE.CanvasTexture,
  carbonRoughnessTex?: THREE.CanvasTexture,
): SharedCarAssets {
  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    ...(carbonNormalTex
      ? { normalMap: carbonNormalTex, normalScale: new THREE.Vector2(0.55, 0.55) }
      : { bumpMap: carbonBumpTex ?? null, bumpScale: 0.005 }),
    roughnessMap: carbonRoughnessTex ?? null,
    roughness: 0.38,
    metalness: 0.25,
    envMapIntensity: 0.92,
  });

  const carbonGlossMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    ...(carbonNormalTex
      ? { normalMap: carbonNormalTex, normalScale: new THREE.Vector2(0.35, 0.35) }
      : { bumpMap: carbonBumpTex ?? null, bumpScale: 0.003 }),
    roughnessMap: carbonRoughnessTex ?? null,
    roughness: 0.32,
    metalness: 0.28,
    envMapIntensity: 1.05,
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
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.38,
  });

  const makeSidewall = (tex: THREE.CanvasTexture) =>
    new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.85,
      metalness: 0.03,
      envMapIntensity: 0.42,
      side: THREE.DoubleSide,
    });

  const tireSidewallByCompound: Record<TireCompound, THREE.MeshStandardMaterial> = {
    soft: makeSidewall(tireSidewallTextures.soft),
    medium: makeSidewall(tireSidewallTextures.medium),
    hard: makeSidewall(tireSidewallTextures.hard),
    inter: makeSidewall(tireSidewallTextures.inter),
    wet: makeSidewall(tireSidewallTextures.wet),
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

  // Stepped Venturi floor plank shape with elongated 2026 forward side-quarter shoulders
  const floorShape = new THREE.Shape();
  floorShape.moveTo(-0.26, 1.48);
  floorShape.lineTo(0.26, 1.48);
  floorShape.lineTo(0.82, 1.18);
  floorShape.lineTo(0.96, -1.16);
  floorShape.lineTo(0.75, -1.42);
  floorShape.lineTo(0.565, -1.96);
  floorShape.lineTo(-0.565, -1.96);
  floorShape.lineTo(-0.75, -1.42);
  floorShape.lineTo(-0.96, -1.16);
  floorShape.lineTo(-0.82, 1.18);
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

  // Open-bottomed, upswept Venturi rear diffuser tunnel (z: -1.70 to -2.42)
  // Kicks upward from low floor throat (y ≈ 0.12) to wide open exit (y ≈ 0.30) with hollow interior!
  const createOpenDiffuserTunnelGeometry = (): THREE.BufferGeometry => {
    const zSlices = [-2.42, -2.24, -2.06, -1.88, -1.70];
    const roofY = [0.305, 0.252, 0.205, 0.162, 0.132];
    const wallBotY = [0.155, 0.145, 0.136, 0.128, 0.120];
    const halfW = [0.562, 0.556, 0.548, 0.540, 0.532];
    const wallT = 0.018;
    const roofT = 0.022;
    const profilePts = 10; // inner U-arch points from left floor -> roof -> right floor

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const sampleArch = (hw: number, yBot: number, yTop: number, t: number): [number, number] => {
      // Smooth flat-roofed inverted-U Venturi tunnel profile
      const x = -hw + t * hw * 2;
      const norm = Math.abs(x / hw);
      // Steep flat side walls curving smoothly into flat high ceiling
      const drop = Math.pow(norm, 5.2);
      const y = yTop - (yTop - yBot) * drop;
      return [x, y];
    };

    // Build closed ring per Z-slice: outer shell left->top->right, then inner shell right->top->left
    const ringPts = (profilePts + 1) * 2;
    for (let s = 0; s < zSlices.length; s++) {
      const z = zSlices[s];
      const hw = halfW[s];
      const yb = wallBotY[s];
      const yt = roofY[s];
      const u = s / (zSlices.length - 1);

      // Outer shell (left floor -> outer top -> right floor)
      for (let i = 0; i <= profilePts; i++) {
        const t = i / profilePts;
        const [x, y] = sampleArch(hw + wallT, yb, yt + roofT, t);
        positions.push(x, y, z);
        uvs.push(u, t);
      }
      // Inner ceiling/wall shell (right floor -> inner ceiling -> left floor)
      for (let i = profilePts; i >= 0; i--) {
        const t = i / profilePts;
        const [x, y] = sampleArch(hw, yb, yt, t);
        positions.push(x, y, z);
        uvs.push(u, t);
      }
    }

    for (let s = 0; s < zSlices.length - 1; s++) {
      for (let i = 0; i < ringPts; i++) {
        const nextI = (i + 1) % ringPts;
        const a = s * ringPts + i;
        const b = s * ringPts + nextI;
        const c = (s + 1) * ringPts + nextI;
        const d = (s + 1) * ringPts + i;
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    // Thin rim face closing the rear edge thickness (leaves tunnel interior 100% OPEN!)
    for (let i = 0; i < profilePts; i++) {
      const outA = i;
      const outB = i + 1;
      const inB = ringPts - 1 - (i + 1);
      const inA = ringPts - 1 - i;
      indices.push(outA, outB, inA);
      indices.push(outB, inB, inA);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };
  const diffuserGeo = createOpenDiffuserTunnelGeometry();

  // Sculpted Monocoque Chassis Tub dipping cleanly down across the open cockpit (z=0.14..0.80)
  // so the driver, steering wheel, OLED display, and pedals sit inside a true open tub!
  const monocoqueGeo = createLoftedGeometry(
    [
      {z: -1.18, cy: 0.44, rx: 0.24, ryTop: 0.23, ryBot: 0.22, expTop: 2.4, expBot: 2.8},
      {z: -0.45, cy: 0.465, rx: 0.33, ryTop: 0.255, ryBot: 0.24, expTop: 2.9, expBot: 3.2},
      {z: -0.02, cy: 0.455, rx: 0.34, ryTop: 0.225, ryBot: 0.23, expTop: 3.1, expBot: 3.2},
      {z: 0.10, cy: 0.395, rx: 0.33, ryTop: 0.115, ryBot: 0.18, expTop: 3.2, expBot: 3.3},
      {z: 0.22, cy: 0.355, rx: 0.325, ryTop: 0.035, ryBot: 0.145, expTop: 3.6, expBot: 3.4},
      {z: 0.78, cy: 0.355, rx: 0.30, ryTop: 0.035, ryBot: 0.145, expTop: 3.6, expBot: 3.4},
      {z: 0.90, cy: 0.430, rx: 0.285, ryTop: 0.195, ryBot: 0.195, expTop: 3.1, expBot: 3.2},
      {z: 1.04, cy: 0.445, rx: 0.268, ryTop: 0.192, ryBot: 0.195, expTop: 3.0, expBot: 3.2},
      {z: 1.32, cy: 0.438, rx: 0.228, ryTop: 0.175, ryBot: 0.165, expTop: 2.9, expBot: 3.0},
    ],
    24,
  );

  // Two-stage sloping F1 nose with high chassis bulkhead, convex droop over axle, and raised underside belly
  // (matches side-view reference blueprint with clean air gap beneath nose & twin wing pylons)
  const noseGeo = createLoftedGeometry(
    [
      {z: 1.24, cy: 0.442, rx: 0.226, ryTop: 0.176, ryBot: 0.164, expTop: 2.85, expBot: 2.6},
      {z: 1.56, cy: 0.422, rx: 0.196, ryTop: 0.158, ryBot: 0.142, expTop: 2.75, expBot: 2.5},
      {z: 1.88, cy: 0.390, rx: 0.166, ryTop: 0.128, ryBot: 0.118, expTop: 2.60, expBot: 2.4},
      {z: 2.18, cy: 0.340, rx: 0.138, ryTop: 0.095, ryBot: 0.088, expTop: 2.42, expBot: 2.25},
      {z: 2.46, cy: 0.282, rx: 0.112, ryTop: 0.068, ryBot: 0.060, expTop: 2.25, expBot: 2.15},
      {z: 2.70, cy: 0.232, rx: 0.090, ryTop: 0.048, ryBot: 0.038, expTop: 2.12, expBot: 2.05},
      {z: 2.86, cy: 0.198, rx: 0.072, ryTop: 0.034, ryBot: 0.022, expTop: 2.02, expBot: 2.0},
    ],
    32,
  );

  // Sleek rounded duckbill nose tip floating cleanly forward above the front wing mainplane
  const noseTipGeo = createLoftedGeometry(
    [
      {z: 2.72, cy: 0.228, rx: 0.089, ryTop: 0.046, ryBot: 0.034, expTop: 2.12, expBot: 2.02},
      {z: 2.86, cy: 0.200, rx: 0.072, ryTop: 0.034, ryBot: 0.022, expTop: 2.02, expBot: 2.0},
      {z: 2.95, cy: 0.184, rx: 0.052, ryTop: 0.023, ryBot: 0.013, expTop: 2.0, expBot: 2.0},
      {z: 3.00, cy: 0.176, rx: 0.028, ryTop: 0.012, ryBot: 0.007, expTop: 2.0, expBot: 2.0},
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

  // Sleek low-profile curved outwash-flared F1 Front Wing Endplates matched to compacted low cascade
  const fwEpShape = new THREE.Shape();
  fwEpShape.moveTo(-0.27, -0.072);
  fwEpShape.lineTo(0.22, -0.072);
  fwEpShape.bezierCurveTo(0.30, -0.02, 0.27, 0.10, 0.10, 0.168);
  fwEpShape.bezierCurveTo(-0.07, 0.185, -0.21, 0.135, -0.26, 0.075);
  fwEpShape.quadraticCurveTo(-0.29, 0.005, -0.27, -0.072);
  const fwEndplateGeo = new THREE.ExtrudeGeometry(fwEpShape, {
    depth: 0.010,
    bevelEnabled: true,
    bevelThickness: 0.0024,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 18,
  });
  fwEndplateGeo.center();
  fwEndplateGeo.rotateY(Math.PI / 2);

  // Ultra-sleek, shorter (-0.14..+0.16), razor-thin (depth 0.007) rolled modern Rear Wing Endplates
  // with inward-tapered lower half and smooth rounded corners
  const rwEpShape = new THREE.Shape();
  rwEpShape.moveTo(-0.155, -0.14);
  rwEpShape.quadraticCurveTo(0.005, -0.138, 0.145, -0.135);
  rwEpShape.bezierCurveTo(0.245, -0.06, 0.275, 0.06, 0.225, 0.152);
  rwEpShape.quadraticCurveTo(0.015, 0.162, -0.215, 0.148);
  rwEpShape.bezierCurveTo(-0.265, 0.055, -0.228, -0.065, -0.155, -0.14);
  const rwEndplateGeo = new THREE.ExtrudeGeometry(rwEpShape, {
    depth: 0.007,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0018,
    bevelSegments: 2,
    curveSegments: 18,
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
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.0035,
    bevelSegments: 2,
    curveSegments: 14,
  });
  rwPylonGeo.center();
  rwPylonGeo.rotateY(Math.PI / 2);

  // Authentic Y-Shaped 3D F1 Halo (raised subtly for realistic visor sightline beneath the hoop)
  const haloCenterCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.615, 1.05),
    new THREE.Vector3(0, 0.755, 0.91),
    new THREE.Vector3(0, 0.855, 0.78),
  ]);
  const haloLeftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.855, 0.78),
    new THREE.Vector3(0.25, 0.84, 0.65),
    new THREE.Vector3(0.325, 0.80, 0.35),
    new THREE.Vector3(0.285, 0.69, 0.04),
  ]);
  const haloRightCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.855, 0.78),
    new THREE.Vector3(-0.25, 0.84, 0.65),
    new THREE.Vector3(-0.325, 0.80, 0.35),
    new THREE.Vector3(-0.285, 0.69, 0.04),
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

  const exhaustGeo = new THREE.CylinderGeometry(0.056, 0.064, 0.32, 16, 1, true);
  exhaustGeo.rotateX(Math.PI / 2);
  const wastegateGeo = new THREE.CylinderGeometry(0.019, 0.022, 0.24, 10, 1, true);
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
    diffuserStrakeGeo: new THREE.BoxGeometry(0.009, 0.175, 0.68),
    monocoqueGeo,
    cockpitTubGeo: new THREE.BoxGeometry(0.42, 0.18, 0.88),
    headrestGeo: new THREE.BoxGeometry(0.46, 0.12, 0.32),
    noseGeo,
    noseTipGeo,
    sidepodLGeo: createSidepodGeometry(1),
    sidepodRGeo: createSidepodGeometry(-1),
    sidepodLiveryPlateGeo: new THREE.PlaneGeometry(1.36, 0.25),
    intakeFrameGeo: new THREE.BoxGeometry(0.42, 0.16, 0.1),
    intakeDarkGeo: new THREE.BoxGeometry(0.35, 0.11, 0.12),
    engineCoverGeo,
    airboxGeo,
    airboxHoleGeo,
    tCamGeo: new THREE.BoxGeometry(0.34, 0.048, 0.12),
    sharkFinGeo,
    fwMainGeo: createWingGeometry(0.972, 0.29, 0.19, 0.028, 0.14, 0.022, 0.05, 32, 0.028, 0.032, 0.06, 0.48),
    fwFlap1Geo: createWingGeometry(0.968, 0.16, 0.118, 0.022, 0.13, 0.024, 0.14, 30, 0.028, 0.038, 0.08, 0.50),
    fwFlap2Geo: createWingGeometry(0.964, 0.14, 0.10, 0.019, 0.12, 0.022, 0.22, 28, 0.030, 0.042, 0.095, 0.52),
    fwFlap3Geo: createWingGeometry(0.958, 0.12, 0.084, 0.017, 0.11, 0.020, 0.30, 26, 0.034, 0.046, 0.105, 0.52),
    fwEndplateGeo,
    fwDiveplaneGeo: new THREE.BoxGeometry(0.09, 0.02, 0.36),
    rwPylonGeo,
    rwMainGeo: createWingGeometry(0.55, 0.29, 0.26, 0.050, 0.02, 0.018, 0.13, 22, 0.046, 0.024, -0.02, 0.52),
    beamWingGeo: createWingGeometry(0.49, 0.17, 0.13, 0.030, 0.04, 0.012, 0.22, 18, 0.02, 0.018, 0.0, 0.45),
    drsFlapGeo: createWingGeometry(0.52, 0.215, 0.195, 0.036, 0.015, 0.014, 0.02, 20, 0.028, 0.016, 0.0, 0.42),
    drsActuatorGeo: new THREE.CylinderGeometry(0.024, 0.032, 0.28, 12),
    rwEndplateGeo,
    haloCenterGeo: new THREE.TubeGeometry(haloCenterCurve, 12, 0.026, 10, false),
    haloLeftGeo: new THREE.TubeGeometry(haloLeftCurve, 16, 0.028, 10, false),
    haloRightGeo: new THREE.TubeGeometry(haloRightCurve, 16, 0.028, 10, false),
    helmetGeo: new THREE.SphereGeometry(0.155, 18, 14),
    helmetAeroGeo: new THREE.BoxGeometry(0.18, 0.026, 0.1),
    visorGeo: new THREE.SphereGeometry(0.161, 14, 10, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.32, Math.PI * 0.22),
    hansGeo: new THREE.TorusGeometry(0.16, 0.032, 8, 16, Math.PI * 1.25),
    exhaustGeo,
    wastegateGeo,
    rearLightGeo: new THREE.BoxGeometry(0.046, 0.138, 0.028),
    mirrorGeo: new THREE.BoxGeometry(0.22, 0.068, 0.12),
    mirrorStayGeo: new THREE.BoxGeometry(0.24, 0.018, 0.03),
    pitotGeo,
    armFrontUpperGeo: new THREE.BoxGeometry(0.58, 0.024, 0.062),
    armFrontLowerGeo: new THREE.BoxGeometry(0.58, 0.022, 0.070),
    armRearGeo: new THREE.BoxGeometry(0.60, 0.026, 0.072),
    pullrodGeo: new THREE.BoxGeometry(0.54, 0.018, 0.032),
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
  assets.carbonMat.normalMap?.dispose();
  assets.carbonMat.roughnessMap?.dispose();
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

  // Ground contact blob-shadow quad under every car (always on — zero real-time shadow maps)
  const effectiveCast = false;
  const effectiveReceive = false;
  const shadowMat = new THREE.MeshBasicMaterial({
    map: assets.shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
  });
  disposableMaterials.push(shadowMat);
  const shadowMesh = new THREE.Mesh(assets.shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.022, 0.12);
  shadowMesh.castShadow = false;
  shadowMesh.receiveShadow = false;
  root.add(shadowMesh);

  // Build ultra-lightweight low-poly F1 LOD proxy (<450 tris) for distant AI cars (>35m)
  let proxyGroup: THREE.Group | null = null;
  let proxyActive = false;
  let proxyWheelMeshes: THREE.Mesh[] = [];
  if (!isHero) {
    const pg = getSharedProxyGeos();
    proxyGroup = new THREE.Group();
    proxyGroup.name = 'f1_lod_proxy';
    proxyGroup.visible = false;
    const pBodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(team.primaryColor),
      roughness: team.chassisStyle === 'matte' ? 0.55 : 0.34,
      metalness: team.chassisStyle === 'metallic' ? 0.42 : 0.14,
      envMapIntensity: 0.4,
    });
    const pAccentMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(team.secondaryColor),
      roughness: 0.44,
      metalness: 0.16,
      envMapIntensity: 0.35,
    });
    const pDarkMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.85,
      metalness: 0.05,
      envMapIntensity: 0.25,
    });
    const pHelmetMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(driver.helmetColor),
      roughness: 0.35,
      metalness: 0.1,
    });
    disposableMaterials.push(pBodyMat, pAccentMat, pDarkMat, pHelmetMat);

    const addP = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (rx !== 0) m.rotation.x = rx;
      m.castShadow = false;
      m.receiveShadow = false;
      proxyGroup!.add(m);
      return m;
    };

    addP(pg.floor, pDarkMat, 0, 0.09, -0.1);
    addP(pg.nose, pBodyMat, 0, 0.29, 1.52, 0.07);
    addP(pg.tub, pBodyMat, 0, 0.34, 0.02);
    addP(pg.sidepods, pBodyMat, 0, 0.28, -0.35);
    addP(pg.airbox, pAccentMat, 0, 0.62, -0.82);
    addP(pg.frontWing, pAccentMat, 0, 0.16, 2.38);
    addP(pg.rearWing, pAccentMat, 0, 0.78, -2.02);
    addP(pg.rearEndplate, pBodyMat, -0.52, 0.62, -1.96);
    addP(pg.rearEndplate, pBodyMat, 0.52, 0.62, -1.96);
    const halo = addP(pg.halo, pDarkMat, 0, 0.56, 0.42, Math.PI / 2);
    halo.rotation.z = 0;
    addP(pg.helmet, pHelmetMat, 0, 0.61, 0.16);
    proxyWheelMeshes = [
      addP(pg.wheelF, pDarkMat, 0.82, 0.35, 1.68),
      addP(pg.wheelF, pDarkMat, -0.82, 0.35, 1.68),
      addP(pg.wheelR, pDarkMat, 0.82, 0.355, -1.66),
      addP(pg.wheelR, pDarkMat, -0.82, 0.355, -1.66),
    ];
    root.add(proxyGroup);
  }

  // Physically calibrated automotive paint (smooth clearcoat highlights without plastic glare)
  const liveryTex = createTeamLiveryTexture(team, driver.number, assets.maxAnisotropy);
  disposableTextures.push(liveryTex);

  const isMatte = team.chassisStyle === 'matte';
  const isMetallic = team.chassisStyle === 'metallic';
  // Authentic F1 RB22-calibrated PBR finishes: deep satin-matte, metallic flake, or wet gloss lacquer
  const paintRoughness = isMatte ? 0.42 : isMetallic ? 0.22 : 0.16;
  const paintMetalness = isMetallic ? 0.78 : isMatte ? 0.26 : 0.28;
  const coatStrength = isMatte ? 0.35 : 1.0;
  const coatRough = isMatte ? 0.30 : 0.07;
  const coatIor = isMetallic ? 1.54 : isMatte ? 1.48 : 1.52;
  const coatReflect = isMetallic ? 0.96 : isMatte ? 0.56 : 0.92;
  const coatEnv = isMatte ? 1.12 : isMetallic ? 1.78 : 1.62;

  const enableClearcoat = false;
  const paintMat = isHero
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(team.primaryColor),
        roughness: Math.max(0.28, paintRoughness + 0.04),
        metalness: Math.min(0.45, paintMetalness),
        envMapIntensity: 0.3,
      })
    : new THREE.MeshLambertMaterial({
        color: new THREE.Color(team.primaryColor),
      });
  const liveryPlateMat = isHero
    ? new THREE.MeshStandardMaterial({
        map: liveryTex,
        roughness: Math.max(0.28, paintRoughness + 0.05),
        metalness: Math.min(0.4, paintMetalness * 0.65),
        envMapIntensity: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    : new THREE.MeshLambertMaterial({
        map: liveryTex,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
  const accentMat = isHero
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(team.accentColor),
        roughness: 0.3,
        metalness: 0.25,
        envMapIntensity: 0.3,
      })
    : new THREE.MeshLambertMaterial({
        color: new THREE.Color(team.accentColor),
      });
  const secondaryMat = isHero
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(team.secondaryColor),
        roughness: 0.38,
        metalness: 0.22,
        envMapIntensity: 0.3,
      })
    : new THREE.MeshLambertMaterial({
        color: new THREE.Color(team.secondaryColor),
      });
  const helmetMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(driver.helmetColor),
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(driver.visorColor),
    roughness: 0.12,
    metalness: 0.85,
    envMapIntensity: 0.3,
  });
  disposableMaterials.push(paintMat, liveryPlateMat, accentMat, secondaryMat, helmetMat, visorMat);
  void coatStrength;
  void coatRough;
  void coatIor;
  void coatReflect;
  void coatEnv;
  void enableClearcoat;

  const markShadow = (m: THREE.Object3D) => {
    m.castShadow = false;
    m.receiveShadow = false;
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

  // Open-bottomed upswept diffuser divided by sharp vertical strake blades visible from behind
  const strakeCount = isHero ? 3 : 2;
  for (let i = -strakeCount; i <= strakeCount; i++) {
    const ds = new THREE.Mesh(assets.diffuserStrakeGeo, assets.carbonGlossMat);
    const frac = i / Math.max(1, strakeCount);
    ds.position.set(frac * 0.45, 0.205 + Math.abs(frac) * 0.012, -2.08);
    ds.rotation.x = 0.24;
    ds.rotation.y = frac * 0.18;
    bodyGroup.add(ds);
  }
  const gurneyLip = new THREE.Mesh(assets.fwSlotBracketGeo, accentMat);
  gurneyLip.scale.set(56, 0.14, 0.38);
  gurneyLip.position.set(0, 0.335, -2.42);
  bodyGroup.add(gurneyLip);

  if (isHero) {
    for (let s = -1; s <= 1; s += 2) {
      const vs = new THREE.Mesh(assets.venturiStrakeGeo, assets.carbonGlossMat);
      vs.position.set(s * 0.60, 0.21, 0.72);
      vs.rotation.y = s * -0.16;
      bodyGroup.add(vs);
      // Sharp outer diffuser side flick-up winglets aligned to open tunnel wall
      const dFlick = new THREE.Mesh(assets.fwDiveplaneGeo, assets.carbonGlossMat);
      dFlick.scale.set(0.42, 0.62, 0.90);
      dFlick.position.set(s * 0.575, 0.24, -2.26);
      dFlick.rotation.z = s * 0.40;
      dFlick.rotation.x = 0.24;
      bodyGroup.add(dFlick);
      // Titanium trailing channel edge blades
      const dEdge = new THREE.Mesh(assets.fwSlotBracketGeo, assets.titaniumMat);
      dEdge.scale.set(0.30, 1.35, 0.95);
      dEdge.position.set(s * 0.545, 0.23, -2.40);
      dEdge.rotation.z = s * -0.05;
      bodyGroup.add(dEdge);
    }
  }

  // 2. Sculpted Lofted Monocoque, Cockpit Recess, Headrest & Nose Cone
  const monocoque = new THREE.Mesh(assets.monocoqueGeo, paintMat);
  markShadow(monocoque);
  bodyGroup.add(monocoque);

  // Recessed open cockpit tub (clean well below wheel/arms for full driver & steering clearance)
  const cockpitTub = new THREE.Mesh(assets.cockpitTubGeo, assets.carbonMat);
  cockpitTub.scale.set(1.18, 0.30, 1.24);
  cockpitTub.position.set(0, 0.388, 0.44);
  markShadow(cockpitTub);
  bodyGroup.add(cockpitTub);

  // Exterior painted side coaming walls framing the open cockpit tub on every car
  for (let s = -1; s <= 1; s += 2) {
    const coamingWall = new THREE.Mesh(assets.floorEdgeGeo, paintMat);
    coamingWall.scale.set(1.05, 2.35, 0.43);
    coamingWall.position.set(s * 0.312, 0.545, 0.44);
    coamingWall.rotation.z = s * -0.12;
    markShadow(coamingWall);
    bodyGroup.add(coamingWall);
  }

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

    // Forward dash bulkhead sealing the front of the open cockpit tub
    const dashBulkhead = new THREE.Mesh(assets.cockpitTubGeo, alcantaraMat);
    dashBulkhead.scale.set(1.36, 1.15, 0.09);
    dashBulkhead.position.set(0, 0.525, 0.90);
    dashBulkhead.rotation.x = 0.10;
    markShadow(dashBulkhead);
    bodyGroup.add(dashBulkhead);

    // Sculpted carbon-fiber cockpit cover panel directly in front of the steering wheel
    // bridging the empty column well seamlessly up into the front bulkhead cowling
    const dashCoverGeo = new THREE.BoxGeometry(0.56, 0.058, 0.34);
    disposableGeometries.push(dashCoverGeo);
    const dashCover = new THREE.Mesh(dashCoverGeo, assets.carbonMat);
    dashCover.position.set(0, 0.625, 0.77);
    dashCover.rotation.x = 0.08;
    markShadow(dashCover);
    bodyGroup.add(dashCover);

    const dashRearFaceGeo = new THREE.BoxGeometry(0.54, 0.145, 0.036);
    disposableGeometries.push(dashRearFaceGeo);
    const dashRearFace = new THREE.Mesh(dashRearFaceGeo, alcantaraMat);
    dashRearFace.position.set(0, 0.585, 0.618);
    dashRearFace.rotation.x = -0.14;
    markShadow(dashRearFace);
    bodyGroup.add(dashRearFace);

    for (let s = -1; s <= 1; s += 2) {
      const dashGussetGeo = new THREE.BoxGeometry(0.055, 0.12, 0.33);
      disposableGeometries.push(dashGussetGeo);
      const gusset = new THREE.Mesh(dashGussetGeo, assets.carbonGlossMat);
      gusset.position.set(s * 0.275, 0.595, 0.765);
      gusset.rotation.z = s * -0.12;
      bodyGroup.add(gusset);
    }

    // Subtle carbon nose cowling brow + translucent curved aero windscreen lip ahead of the cover panel
    const cowlingBrow = new THREE.Mesh(assets.headrestGeo, assets.carbonGlossMat);
    cowlingBrow.scale.set(1.12, 0.28, 0.42);
    cowlingBrow.position.set(0, 0.642, 0.905);
    cowlingBrow.rotation.x = -0.06;
    bodyGroup.add(cowlingBrow);

    const aeroScreen = new THREE.Mesh(assets.sidepodLiveryPlateGeo, aeroScreenMat);
    aeroScreen.scale.set(0.36, 0.17, 1.0);
    aeroScreen.position.set(0, 0.675, 0.875);
    aeroScreen.rotation.x = -0.78;
    bodyGroup.add(aeroScreen);
  }

  const nose = new THREE.Mesh(assets.noseGeo, paintMat);
  markShadow(nose);
  bodyGroup.add(nose);

  const noseTip = new THREE.Mesh(assets.noseTipGeo, accentMat);
  markShadow(noseTip);
  bodyGroup.add(noseTip);
  const dmgList: DamagePartRef[] = [];
  const trackDmgPart = (mesh: THREE.Object3D): DamagePartRef => {
    const ref: DamagePartRef = {
      mesh,
      basePos: mesh.position.clone(),
      baseRot: mesh.rotation.clone(),
    };
    dmgList.push(ref);
    return ref;
  };
  const dmgNoseTip = isHero ? trackDmgPart(noseTip) : undefined;

  // Subtle nose-mounted onboard FIA camera pods & cooling duct inlet matched to raised two-stage nose
  for (let s = -1; s <= 1; s += 2) {
    const camPod = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonGlossMat);
    camPod.scale.set(2.4, 0.32, 1.8);
    camPod.position.set(s * 0.145, 0.342, 2.15);
    camPod.rotation.y = s * -0.06;
    camPod.rotation.z = s * -0.18;
    bodyGroup.add(camPod);
  }
  const noseDuct = new THREE.Mesh(assets.intakeDarkGeo, assets.carbonMat);
  noseDuct.scale.set(0.14, 0.13, 0.18);
  noseDuct.position.set(0, 0.200, 2.91);
  noseDuct.rotation.x = 0.24;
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

  // Clean UV-correct livery plates flush on extended outer sidepod flanks
  const liveryL = new THREE.Mesh(assets.sidepodLiveryPlateGeo, liveryPlateMat);
  liveryL.position.set(0.925, 0.435, 0.14);
  liveryL.rotation.y = Math.PI / 2 - 0.08;
  liveryL.rotation.x = -0.05;
  const liveryR = new THREE.Mesh(assets.sidepodLiveryPlateGeo, liveryPlateMat);
  liveryR.position.set(-0.925, 0.435, 0.14);
  liveryR.rotation.y = -Math.PI / 2 + 0.08;
  liveryR.rotation.x = -0.05;
  bodyGroup.add(liveryL, liveryR);

  // Sidepod radiator intake frames, dark recessed mouths, upper brow vane & cooling gill louvers
  for (let s = -1; s <= 1; s += 2) {
    const frame = new THREE.Mesh(assets.intakeFrameGeo, secondaryMat);
    frame.scale.set(0.88, 0.92, 1.0);
    frame.position.set(s * 0.545, 0.505, 1.16);
    frame.rotation.y = s * -0.11;
    const hole = new THREE.Mesh(assets.intakeDarkGeo, assets.carbonMat);
    hole.scale.set(0.88, 0.92, 1.0);
    hole.position.set(s * 0.545, 0.495, 1.18);
    hole.rotation.y = s * -0.11;
    bodyGroup.add(frame, hole);

    // Subtle carbon intake overbite brow for modern 2026 F1 shark-mouth silhouette
    const brow = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonGlossMat);
    brow.scale.set(24, 0.22, 4.6);
    brow.position.set(s * 0.545, 0.585, 1.17);
    brow.rotation.y = s * -0.11;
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
      floorWing.position.set(s * 0.97, 0.195, -0.58);
      bodyGroup.add(floorWing);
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

  // 5. Sleek Low-Profile 4-Element Stacked Front Wing (nose protrudes cleanly forward past mainplane)
  const fwMain = new THREE.Mesh(assets.fwMainGeo, assets.carbonMat);
  fwMain.position.set(0, 0.115, 2.58);
  markShadow(fwMain);
  bodyGroup.add(fwMain);

  const fwFlap1 = new THREE.Mesh(assets.fwFlap1Geo, paintMat);
  fwFlap1.position.set(0, 0.141, 2.44);
  markShadow(fwFlap1);
  const fwFlap2 = new THREE.Mesh(assets.fwFlap2Geo, paintMat);
  fwFlap2.position.set(0, 0.168, 2.32);
  markShadow(fwFlap2);
  const fwFlap3 = new THREE.Mesh(assets.fwFlap3Geo, accentMat);
  fwFlap3.position.set(0, 0.195, 2.21);
  markShadow(fwFlap3);
  bodyGroup.add(fwFlap1, fwFlap2, fwFlap3);
  const dmgFwFlapUpper = isHero ? trackDmgPart(fwFlap3) : undefined;

  // Sculpted wide-chord twin wing pylons dropping cleanly from the raised nose belly to fwMain (||  ||)
  const fwPylonGeo = new THREE.BoxGeometry(0.015, 0.135, 0.22);
  disposableGeometries.push(fwPylonGeo);
  for (let s = -1; s <= 1; s += 2) {
    const fwPylon = new THREE.Mesh(fwPylonGeo, assets.carbonGlossMat);
    fwPylon.position.set(s * 0.056, 0.172, 2.575);
    fwPylon.rotation.z = s * 0.06;
    markShadow(fwPylon);
    bodyGroup.add(fwPylon);
  }

  // Visible titanium slot-gap separator brackets linking the tightly stacked low cascade
  if (isHero) {
    for (const bx of [-0.74, -0.50, -0.26, 0.26, 0.50, 0.74]) {
      const br = new THREE.Mesh(assets.fwSlotBracketGeo, assets.titaniumMat);
      br.scale.set(0.42, 0.80, 1.05);
      const zCurve = -0.125 * Math.pow(Math.abs(bx) / 0.96, 1.48);
      br.position.set(bx, 0.154, 2.38 + zCurve);
      br.rotation.x = 0.22;
      bodyGroup.add(br);
    }
  }

  let dmgFwEndplateL: DamagePartRef | undefined;
  let dmgFwEndplateR: DamagePartRef | undefined;
  for (let s = -1; s <= 1; s += 2) {
    const ep = new THREE.Mesh(assets.fwEndplateGeo, accentMat);
    ep.position.set(s * 0.978, 0.184, 2.37);
    ep.rotation.y = s * -0.05;
    ep.rotation.z = s * -0.07;
    markShadow(ep);
    bodyGroup.add(ep);
    if (isHero) {
      if (s === -1) dmgFwEndplateL = trackDmgPart(ep);
      else dmgFwEndplateR = trackDmgPart(ep);
      // Clean flush inboard vortex trim fin strictly inside the endplate wall (zero overflow)
      const trim = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonGlossMat);
      trim.scale.set(0.28, 0.34, 1.55);
      trim.position.set(s * 0.928, 0.140, 2.34);
      trim.rotation.y = s * -0.06;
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
  beamWingUpper.position.set(0, 0.56, -2.22);
  beamWingUpper.rotation.x = 0.17;
  bodyGroup.add(beamWingUpper);

  const beamWingLower = new THREE.Mesh(assets.beamWingGeo, assets.carbonMat);
  beamWingLower.position.set(0, 0.43, -2.10);
  beamWingLower.scale.set(0.95, 0.80, 0.88);
  beamWingLower.rotation.x = 0.24;
  bodyGroup.add(beamWingLower);

  const rwMain = new THREE.Mesh(assets.rwMainGeo, paintMat);
  rwMain.position.set(0, 0.88, -2.2);
  markShadow(rwMain);
  bodyGroup.add(rwMain);

  // TRUE trailing-edge DRS hinge group so curved flap opens cleanly without clipping slot gap
  const drsHinge = new THREE.Group();
  drsHinge.position.set(0, 1.025, -2.35);
  drsHinge.rotation.x = 0.34;
  const drsFlapMesh = new THREE.Mesh(assets.drsFlapGeo, accentMat);
  drsFlapMesh.position.set(0, 0, 0.105);
  markShadow(drsFlapMesh);
  drsHinge.add(drsFlapMesh);
  bodyGroup.add(drsHinge);

  const actuator = new THREE.Mesh(assets.drsActuatorGeo, assets.titaniumMat);
  actuator.position.set(0, 0.995, -2.25);
  bodyGroup.add(actuator);

  let dmgRwEndplateL: DamagePartRef | undefined;
  let dmgRwEndplateR: DamagePartRef | undefined;
  for (let s = -1; s <= 1; s += 2) {
    const rwEp = new THREE.Mesh(assets.rwEndplateGeo, secondaryMat);
    rwEp.position.set(s * 0.548, 0.92, -2.22);
    markShadow(rwEp);
    bodyGroup.add(rwEp);
    if (isHero) {
      if (s === -1) dmgRwEndplateL = trackDmgPart(rwEp);
      else dmgRwEndplateR = trackDmgPart(rwEp);
    }
    if (isHero) {
      const rwTrim = new THREE.Mesh(assets.fwSlotBracketGeo, accentMat);
      rwTrim.scale.set(0.68, 0.18, 8.2);
      rwTrim.position.set(s * 0.553, 1.055, -2.22);
      rwTrim.rotation.x = 0.05;
      bodyGroup.add(rwTrim);
      // Lower rear-wing slim aero strake aligned to reduced tapered endplate height
      const gill = new THREE.Mesh(assets.fwSlotBracketGeo, assets.carbonGlossMat);
      gill.scale.set(0.65, 0.16, 5.2);
      gill.position.set(s * 0.553, 0.825, -2.22);
      gill.rotation.x = 0.14;
      bodyGroup.add(gill);
    }
  }

  // 7. Rear Crash Structure, FIA Multi-LED Tail/Rain Light & Hollow Titanium Exhaust + Wastegates
  const crashPodGeo = new THREE.BoxGeometry(0.115, 0.175, 0.50);
  disposableGeometries.push(crashPodGeo);
  const crashPod = new THREE.Mesh(crashPodGeo, assets.carbonMat);
  crashPod.position.set(0, 0.33, -2.20);
  markShadow(crashPod);
  bodyGroup.add(crashPod);

  const bezelGeo = new THREE.BoxGeometry(0.066, 0.158, 0.032);
  disposableGeometries.push(bezelGeo);
  const lightBezel = new THREE.Mesh(bezelGeo, assets.carbonGlossMat);
  lightBezel.position.set(0, 0.33, -2.446);
  bodyGroup.add(lightBezel);

  const rearLightMat = new THREE.MeshBasicMaterial({color: 0x6b0c0c});
  disposableMaterials.push(rearLightMat);
  const rearLight = new THREE.Mesh(assets.rearLightGeo, rearLightMat);
  rearLight.position.set(0, 0.33, -2.46);
  bodyGroup.add(rearLight);

  if (isHero) {
    // Crisp dark divider ribs creating segmented FIA vertical LED matrix
    const ribGeo = new THREE.BoxGeometry(0.052, 0.008, 0.01);
    disposableGeometries.push(ribGeo);
    for (let r = -2; r <= 2; r++) {
      const rib = new THREE.Mesh(ribGeo, assets.carbonMat);
      rib.position.set(0, 0.33 + r * 0.025, -2.475);
      bodyGroup.add(rib);
    }
  }

  // Detailed hollow-bore main Inconel/titanium tailpipe protruding cleanly past engine cover above diffuser
  const sootMat = new THREE.MeshStandardMaterial({
    color: 0x0b0c0e,
    roughness: 0.96,
    metalness: 0.08,
  });
  disposableMaterials.push(sootMat);

  const exhaustGroup = new THREE.Group();
  exhaustGroup.position.set(0, 0.50, -2.26);
  exhaustGroup.rotation.x = -0.08;
  const exhaustOuter = new THREE.Mesh(assets.exhaustGeo, assets.titaniumMat);
  exhaustOuter.material = assets.titaniumMat;
  const exInnerGeo = new THREE.CylinderGeometry(0.049, 0.052, 0.30, 14);
  exInnerGeo.rotateX(Math.PI / 2);
  disposableGeometries.push(exInnerGeo);
  const exBore = new THREE.Mesh(exInnerGeo, sootMat);
  exBore.position.set(0, 0, 0.012);
  const exCollarGeo = new THREE.TorusGeometry(0.064, 0.010, 8, 18);
  disposableGeometries.push(exCollarGeo);
  const exCollar = new THREE.Mesh(exCollarGeo, assets.darkMetalMat);
  exCollar.position.set(0, 0, 0.14);
  const exTipRingGeo = new THREE.TorusGeometry(0.055, 0.006, 8, 18);
  disposableGeometries.push(exTipRingGeo);
  const exTipRing = new THREE.Mesh(exTipRingGeo, assets.titaniumMat);
  exTipRing.position.set(0, 0, -0.156);
  exhaustGroup.add(exhaustOuter, exBore, exCollar, exTipRing);
  bodyGroup.add(exhaustGroup);

  const wgInnerGeo = new THREE.CylinderGeometry(0.015, 0.016, 0.22, 8);
  wgInnerGeo.rotateX(Math.PI / 2);
  disposableGeometries.push(wgInnerGeo);
  for (let s = -1; s <= 1; s += 2) {
    const wgGroup = new THREE.Group();
    wgGroup.position.set(s * 0.082, 0.472, -2.22);
    wgGroup.rotation.x = -0.07;
    const wg = new THREE.Mesh(assets.wastegateGeo, assets.darkMetalMat);
    const wgBore = new THREE.Mesh(wgInnerGeo, sootMat);
    wgBore.position.set(0, 0, 0.012);
    wgGroup.add(wg, wgBore);
    bodyGroup.add(wgGroup);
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
  // Grouped so FPP cockpit camera hides the player's own helmet with zero lens clipping!
  const driverHeadGroup = new THREE.Group();
  const hans = new THREE.Mesh(assets.hansGeo, secondaryMat);
  hans.rotation.x = Math.PI / 2 - 0.15;
  hans.rotation.z = -Math.PI * 0.125;
  hans.position.set(0, 0.66, 0.14);
  driverHeadGroup.add(hans);

  const helmet = new THREE.Mesh(assets.helmetGeo, helmetMat);
  helmet.position.set(0, 0.77, 0.16);
  helmet.scale.set(0.96, 1.0, 1.08);
  markShadow(helmet);
  driverHeadGroup.add(helmet);

  const visor = new THREE.Mesh(assets.visorGeo, visorMat);
  visor.position.set(0, 0.77, 0.172);
  visor.rotation.y = 0; // Facing +Z
  driverHeadGroup.add(visor);

  if (isHero) {
    const hAero = new THREE.Mesh(assets.helmetAeroGeo, accentMat);
    hAero.position.set(0, 0.88, 0.09);
    driverHeadGroup.add(hAero);
  }
  bodyGroup.add(driverHeadGroup);

  if (isHero) {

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
    }
  }

  // 10. Sculpted Suspension Wishbones, Pushrods & Functional Side Mirrors
  // Terminated cleanly at inboard brake ducts (zero clipping through rims/tires during steering & travel)
  const sideMirrorGlassMeshes: THREE.Mesh[] = [];
  const mirrorGlassGeo = new THREE.PlaneGeometry(0.185, 0.052);
  const mgUv = mirrorGlassGeo.attributes.uv as THREE.BufferAttribute;
  for (let u = 0; u < mgUv.count; u++) {
    mgUv.setX(u, 1.0 - mgUv.getX(u));
  }
  mgUv.needsUpdate = true;
  const mirrorGlassMat = new THREE.MeshStandardMaterial({
    color: 0xdce7f2,
    roughness: 0.04,
    metalness: 0.96,
    envMapIntensity: 1.85,
  });
  disposableGeometries.push(mirrorGlassGeo);
  disposableMaterials.push(mirrorGlassMat);

  for (let s = -1; s <= 1; s += 2) {
    const fUp = new THREE.Mesh(assets.armFrontUpperGeo, assets.carbonMat);
    fUp.position.set(s * 0.49, 0.415, 1.62);
    fUp.rotation.z = s * -0.06;
    const fLo = new THREE.Mesh(assets.armFrontLowerGeo, assets.carbonMat);
    fLo.position.set(s * 0.49, 0.255, 1.64);
    fLo.rotation.z = s * 0.04;
    const fPush = new THREE.Mesh(assets.pullrodGeo, assets.darkMetalMat);
    fPush.position.set(s * 0.47, 0.34, 1.60);
    fPush.rotation.z = s * -0.32;
    const rUp = new THREE.Mesh(assets.armRearGeo, assets.carbonMat);
    rUp.position.set(s * 0.45, 0.42, -1.64);
    rUp.rotation.z = s * -0.05;
    const rLo = new THREE.Mesh(assets.armRearGeo, assets.carbonMat);
    rLo.position.set(s * 0.45, 0.255, -1.68);
    rLo.rotation.z = s * 0.03;
    bodyGroup.add(fUp, fLo, fPush, rUp, rLo);

    const mirror = new THREE.Mesh(assets.mirrorGeo, paintMat);
    mirror.position.set(s * 0.54, 0.675, 0.72);
    const mirrorGlass = new THREE.Mesh(mirrorGlassGeo, mirrorGlassMat);
    mirrorGlass.position.set(0, 0, -0.062);
    mirrorGlass.rotation.y = Math.PI + s * -0.08;
    mirror.add(mirrorGlass);
    sideMirrorGlassMeshes.push(mirrorGlass);

    const stay = new THREE.Mesh(assets.mirrorStayGeo, assets.carbonMat);
    stay.position.set(s * 0.44, 0.65, 0.72);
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
  flPivot.position.set(0.98, 0.36, 1.64);
  const frPivot = new THREE.Group();
  frPivot.position.set(-0.98, 0.36, 1.64);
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
    // Extended machined titanium steering column + anodized quick-release collar entering the cockpit cover panel
    const colGeo = new THREE.CylinderGeometry(0.019, 0.023, 0.24, 16);
    disposableGeometries.push(colGeo);
    const colMat = assets.titaniumMat;
    const column = new THREE.Mesh(colGeo, colMat);
    column.rotation.x = Math.PI / 2 - 0.14;
    column.position.set(0, 0.622, 0.675);
    bodyGroup.add(column);

    const collarGeo = new THREE.CylinderGeometry(0.029, 0.029, 0.028, 16);
    disposableGeometries.push(collarGeo);
    const collar = new THREE.Mesh(collarGeo, assets.darkMetalMat);
    collar.rotation.x = Math.PI / 2 - 0.14;
    collar.position.set(0, 0.634, 0.594);
    bodyGroup.add(collar);

    const alcantaraTex = createAlcantaraTexture(assets.maxAnisotropy);
    disposableTextures.push(alcantaraTex);

    steeringWheelGroup = new THREE.Group();
    steeringWheelGroup.position.set(0, 0.642, 0.555);
    steeringWheelGroup.rotation.x = -0.18;
    steeringWheelGroup.scale.set(0.95, 0.95, 1.0);

    const wheelCarbonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: assets.carbonMat.map,
      bumpMap: assets.carbonMat.bumpMap,
      bumpScale: 0.004,
      roughness: 0.42,
      metalness: 0.24,
      envMapIntensity: 0.82,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: alcantaraTex,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.28,
    });
    const dialBezelMat = new THREE.MeshStandardMaterial({
      color: 0x8d96a4,
      roughness: 0.28,
      metalness: 0.90,
    });
    const knurlMat = new THREE.MeshStandardMaterial({
      color: 0x1b1f26,
      roughness: 0.72,
      metalness: 0.35,
    });
    const trimAccentMat = new THREE.MeshStandardMaterial({
      color: 0x3b424f,
      roughness: 0.38,
      metalness: 0.65,
    });
    disposableMaterials.push(wheelCarbonMat, gripMat, dialBezelMat, knurlMat, trimAccentMat);

    const yoke = new THREE.Mesh(assets.wheelYokeGeo, wheelCarbonMat);
    markShadow(yoke);
    steeringWheelGroup.add(yoke);

    // Bare ergonomic Alcantara wheel grips with anodized collars & titanium paddles (no placeholder driver hands)
    for (let s = -1; s <= 1; s += 2) {
      const grip = new THREE.Mesh(assets.wheelGripGeo, gripMat);
      grip.position.set(s * 0.149, -0.004, -0.002);
      grip.rotation.z = s * 0.08;
      steeringWheelGroup.add(grip);

      const topRing = new THREE.Mesh(assets.wheelGripGeo, trimAccentMat);
      topRing.scale.set(1.07, 0.085, 1.07);
      topRing.position.set(s * 0.146, 0.046, -0.002);
      topRing.rotation.z = s * 0.08;
      steeringWheelGroup.add(topRing);

      const midRing = new THREE.Mesh(assets.wheelGripGeo, dialBezelMat);
      midRing.scale.set(1.05, 0.045, 1.05);
      midRing.position.set(s * 0.149, -0.004, -0.002);
      midRing.rotation.z = s * 0.08;
      steeringWheelGroup.add(midRing);

      const botRing = new THREE.Mesh(assets.wheelGripGeo, trimAccentMat);
      botRing.scale.set(1.07, 0.085, 1.07);
      botRing.position.set(s * 0.152, -0.052, -0.002);
      botRing.rotation.z = s * 0.08;
      steeringWheelGroup.add(botRing);

      // Thumb-level machined rotary dial encoders flanking the grips
      const thumbDialGeo = new THREE.CylinderGeometry(0.011, 0.012, 0.012, 12);
      disposableGeometries.push(thumbDialGeo);
      const thumbDial = new THREE.Mesh(thumbDialGeo, dialBezelMat);
      thumbDial.rotation.x = Math.PI / 2;
      thumbDial.position.set(s * 0.118, 0.024, -0.016);
      steeringWheelGroup.add(thumbDial);

      const thumbCapGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.006, 10);
      disposableGeometries.push(thumbCapGeo);
      const thumbCap = new THREE.Mesh(thumbCapGeo, s === -1 ? accentMat : knurlMat);
      thumbCap.rotation.x = Math.PI / 2;
      thumbCap.position.set(s * 0.118, 0.024, -0.021);
      steeringWheelGroup.add(thumbCap);

      // Brushed titanium shift paddles + carbon clutch paddles behind the wheel
      const shiftPaddle = new THREE.Mesh(assets.wheelPaddleGeo, assets.titaniumMat);
      shiftPaddle.position.set(s * 0.096, 0.022, 0.026);
      steeringWheelGroup.add(shiftPaddle);

      const clutchPaddle = new THREE.Mesh(assets.wheelPaddleGeo, assets.carbonMat);
      clutchPaddle.scale.set(0.82, 0.78, 1.0);
      clutchPaddle.position.set(s * 0.082, -0.032, 0.026);
      steeringWheelGroup.add(clutchPaddle);
    }

    // Slim matte-carbon top visor brow with hairline team-accent stripe (replaces chunky yellow block)
    const brow = new THREE.Mesh(assets.wheelBrowGeo, assets.carbonMat);
    brow.scale.set(1.06, 0.78, 0.92);
    brow.position.set(0, 0.070, -0.006);
    steeringWheelGroup.add(brow);

    const browAccentGeo = new THREE.BoxGeometry(0.19, 0.003, 0.004);
    disposableGeometries.push(browAccentGeo);
    const browAccent = new THREE.Mesh(browAccentGeo, accentMat);
    browAccent.position.set(0, 0.070, -0.019);
    steeringWheelGroup.add(browAccent);

    // True 4-bar slim carbon bezel perimeter framing the unobstructed live OLED telemetry display
    const hRailGeo = new THREE.BoxGeometry(0.168, 0.006, 0.008);
    const vRailGeo = new THREE.BoxGeometry(0.006, 0.086, 0.008);
    disposableGeometries.push(hRailGeo, vRailGeo);
    const railTop = new THREE.Mesh(hRailGeo, trimAccentMat);
    railTop.position.set(0, 0.059, -0.016);
    const railBot = new THREE.Mesh(hRailGeo, trimAccentMat);
    railBot.position.set(0, -0.021, -0.016);
    const railL = new THREE.Mesh(vRailGeo, trimAccentMat);
    railL.position.set(-0.081, 0.019, -0.016);
    const railR = new THREE.Mesh(vRailGeo, trimAccentMat);
    railR.position.set(0.081, 0.019, -0.016);
    steeringWheelGroup.add(railTop, railBot, railL, railR);

    steeringScreen = new SteeringWheelScreen(assets.maxAnisotropy);
    const screenMat = new THREE.MeshBasicMaterial({ map: steeringScreen.texture });
    disposableMaterials.push(screenMat);
    const screenGeo = new THREE.PlaneGeometry(0.156, 0.075);
    disposableGeometries.push(screenGeo);
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 0.019, -0.019);
    screenMesh.rotation.y = Math.PI;
    steeringWheelGroup.add(screenMesh);

    const addBtn = (x: number, y: number, colorHex: number, r = 0.0062) => {
      const collarG = new THREE.CylinderGeometry(r + 0.0022, r + 0.0022, 0.006, 12);
      const bm = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.42,
        metalness: 0.12,
        emissive: colorHex,
        emissiveIntensity: 0.14,
      });
      const bg = new THREE.CylinderGeometry(r, r, 0.009, 12);
      disposableMaterials.push(bm);
      disposableGeometries.push(bg, collarG);
      const c = new THREE.Mesh(collarG, knurlMat);
      c.rotation.x = Math.PI / 2;
      c.position.set(x, y, -0.016);
      const m = new THREE.Mesh(bg, bm);
      m.rotation.x = Math.PI / 2;
      m.position.set(x, y, -0.019);
      steeringWheelGroup!.add(c, m);
    };
    const addRotary = (x: number, y: number, colorHex: number) => {
      const rg = new THREE.CylinderGeometry(0.012, 0.012, 0.008, 16);
      const capG = new THREE.CylinderGeometry(0.0085, 0.0085, 0.011, 16);
      const ringM = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.46,
        metalness: 0.15,
      });
      disposableMaterials.push(ringM);
      disposableGeometries.push(rg, capG);
      const ring = new THREE.Mesh(rg, ringM);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, y, -0.016);
      const bezelRing = new THREE.Mesh(capG, dialBezelMat);
      bezelRing.rotation.x = Math.PI / 2;
      bezelRing.position.set(x, y, -0.018);
      const centerDot = new THREE.CylinderGeometry(0.0052, 0.0052, 0.013, 12);
      disposableGeometries.push(centerDot);
      const knob = new THREE.Mesh(centerDot, knurlMat);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(x, y, -0.019);
      steeringWheelGroup!.add(ring, bezelRing, knob);
    };

    // Realistic motorsport button & rotary layout (muted accurate colors, crisp bezels)
    addBtn(0.104, 0.044, 0x16a34a, 0.0056); // DRS
    addBtn(-0.104, 0.044, 0xd97706, 0.0056); // PIT
    addBtn(0.108, 0.016, 0x0284c7, 0.0054); // ERS
    addBtn(-0.108, 0.016, 0xb91c1c, 0.0054); // Overtake
    addBtn(0.104, -0.014, 0xe2e8f0, 0.0052); // Neutral
    addBtn(-0.104, -0.014, 0xca8a04, 0.0052); // Radio
    addRotary(0.056, -0.042, 0xb91c1c); // BBAL
    addRotary(0.0, -0.040, 0xd97706); // STRAT
    addRotary(-0.056, -0.042, 0x0284c7); // DIFF

    bodyGroup.add(steeringWheelGroup);
  }

  const wheels: [THREE.Mesh, THREE.Mesh, THREE.Mesh, THREE.Mesh] = [
    flWheel,
    frWheel,
    rlWheel,
    rrWheel,
  ];

  const RB22_COMPOUND_HEX: Record<TireCompound, number> = {
    soft: 0xef4444,
    medium: 0xfacc15,
    hard: 0xf8fafc,
    inter: 0x22c55e,
    wet: 0x3b82f6,
  };

  let currentCompound: TireCompound = compound;
  const setTireCompound = (newCompound: TireCompound) => {
    if (newCompound === currentCompound) return;
    currentCompound = newCompound;
    const swMat = assets.tireSidewallByCompound[newCompound];
    for (let i = 0; i < sidewallMeshes.length; i++) {
      sidewallMeshes[i].material = swMat;
    }
    if (rb22Rig?.tireCompoundMat) {
      rb22Rig.tireCompoundMat.color.setHex(RB22_COMPOUND_HEX[newCompound]);
      const ghostClone = ghostMatCache.get(rb22Rig.tireCompoundMat);
      if (ghostClone instanceof THREE.MeshStandardMaterial) {
        ghostClone.color.setHex(RB22_COMPOUND_HEX[newCompound]);
      }
    }
  };

  const damagePartsObj: CarDamageParts | undefined = isHero
    ? {
        noseTip: dmgNoseTip,
        fwFlapUpper: dmgFwFlapUpper,
        fwEndplateL: dmgFwEndplateL,
        fwEndplateR: dmgFwEndplateR,
        rwEndplateL: dmgRwEndplateL,
        rwEndplateR: dmgRwEndplateR,
        list: dmgList,
      }
    : undefined;

  const makeDmgRef = (obj: THREE.Object3D | null): DamagePartRef | undefined =>
    obj
      ? {
          mesh: obj,
          basePos: obj.position.clone(),
          baseRot: obj.rotation.clone(),
        }
      : undefined;

  let rb22Rig: RB22CarInstance | null = null;
  let isDisposed = false;
  let currentDrsRot = 0;
  let currentFlexRot = 0;

  const attachRB22 = (instance: RB22CarInstance) => {
    if (isDisposed) {
      instance.dispose();
      return;
    }
    rb22Rig = instance;
    // Keep procedural chassis & steering wheel permanently hidden; show only wheels + real rb.glb
    for (const child of [...bodyGroup.children]) {
      child.visible = false;
    }
    bodyGroup.visible = true;
        const wc = instance.wheelCenters;

    // 1. Force exact Left/Right symmetry so FL==FR and RL==RR in X, Y, Z
    const frontZ = (wc.fl.z + wc.fr.z) * 0.5;
    const rearZ = (wc.rl.z + wc.rr.z) * 0.5;
    const hubY = Math.max(0.32, Math.min(0.39, (wc.fl.y + wc.fr.y + wc.rl.y + wc.rr.y) * 0.25));

    // 2. Align outer tire walls cleanly (compensate for 0.33m front vs 0.42m rear tire widths)
    const baseTrackX = Math.max(
      (Math.abs(wc.fl.x) + Math.abs(wc.fr.x)) * 0.5,
      (Math.abs(wc.rl.x) + Math.abs(wc.rr.x)) * 0.5
    );
    const frontTrackX = baseTrackX + 0.045; // Shifts narrower 0.33m front tire outward so outer faces align
    const rearTrackX = baseTrackX;          // Wider 0.42m rear tire sits cleanly outside rear drum

    // 3. Unified tire outer radius so all 4 tires sit level on y = 0 ground
    const fScale = hubY / 0.36;
    const rScale = hubY / 0.365;

    flPivot.visible = true;
    frPivot.visible = true;
    rlWheel.visible = true;
    rrWheel.visible = true;

    flWheel.scale.setScalar(fScale);
    frWheel.scale.setScalar(fScale);
    rlWheel.scale.setScalar(rScale);
    rrWheel.scale.setScalar(rScale);

    flPivot.position.set(frontTrackX, hubY, frontZ);
    frPivot.position.set(-frontTrackX, hubY, frontZ);
    rlWheel.position.set(rearTrackX, hubY, rearZ);
    rrWheel.position.set(-rearTrackX, hubY, rearZ);

    flPivot.position.set(wc.fl.x, wc.fl.y, wc.fl.z);
    frPivot.position.set(wc.fr.x, wc.fr.y, wc.fr.z);
    rlWheel.position.set(wc.rl.x, wc.rl.y, wc.rl.z);
    rrWheel.position.set(wc.rr.x, wc.rr.y, wc.rr.z);
    if (steeringWheelGroup) steeringWheelGroup.visible = false;

    const ghostMat = root.userData.rb22GhostMaterial as THREE.Material | undefined;
    if (ghostMat) {
      const ghostTargets: THREE.Mesh[] = [];
      instance.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !obj.userData.isGhostDepthProxy) {
          ghostTargets.push(obj);
        }
      });
      for (const obj of ghostTargets) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.renderOrder = 3;
        obj.material = ghostMat;
        if (!obj.userData.hasGhostDepthProxy) {
          const proxy = new THREE.Mesh(obj.geometry, ghostDepthOnlyMat);
          proxy.userData.isGhostDepthProxy = true;
          proxy.castShadow = false;
          proxy.receiveShadow = false;
          proxy.renderOrder = 1;
          proxy.frustumCulled = obj.frustumCulled;
          obj.add(proxy);
          obj.userData.hasGhostDepthProxy = true;
          ghostDepthProxies.push(proxy);
        }
      }
    }

    // Rewire Lab / Proving Ground damage references to visible RB22 wing nodes
    if (damagePartsObj) {
      const fwl = makeDmgRef(instance.frontWingL);
      const fwr = makeDmgRef(instance.frontWingR);
      const rwl = makeDmgRef(instance.rearEndplateL);
      const rwr = makeDmgRef(instance.rearEndplateR);
      damagePartsObj.noseTip = undefined;
      damagePartsObj.fwFlapUpper = undefined;
      damagePartsObj.fwEndplateL = fwl;
      damagePartsObj.fwEndplateR = fwr;
      damagePartsObj.rwEndplateL = rwl;
      damagePartsObj.rwEndplateR = rwr;
      damagePartsObj.list = [fwl, fwr, rwl, rwr].filter((x): x is DamagePartRef => Boolean(x));
    }

    // Expose GLB side mirror glass meshes to live rear-mirror toggle/tint logic
    if (instance.mirrorGlassMeshes.length > 0) {
      sideMirrorGlassMeshes.length = 0;
      for (const gm of instance.mirrorGlassMeshes) {
        sideMirrorGlassMeshes.push(gm);
      }
    }

    // Sync active tire compound stripe color immediately on mount
    if (instance.tireCompoundMat) {
      instance.tireCompoundMat.color.setHex(RB22_COMPOUND_HEX[currentCompound]);
    }

    bodyGroup.add(instance.root);
    if (proxyGroup) {
      proxyGroup.visible = false;
    }
    if (ghostTransparentEnabled) {
      applyGhostTransparency(true, ghostTargetOpacity);
    }
  };

  // Never render the legacy procedural car model while waiting for rb.glb
  for (const child of [...bodyGroup.children]) {
    child.visible = false;
  }
  bodyGroup.visible = false;
  flPivot.visible = false;
  frPivot.visible = false;
  rlWheel.visible = false;
  rrWheel.visible = false;
  if (steeringWheelGroup) steeringWheelGroup.visible = false;
  if (proxyGroup) proxyGroup.visible = false;

  const setLodProxy = (useProxy: boolean) => {
    // Legacy procedural LOD proxy disabled — keep real rb.glb mounted without fallback boxes
    if (isHero) return;
    proxyActive = useProxy;
    if (proxyGroup) proxyGroup.visible = false;
    if (rb22Rig) {
      rb22Rig.root.visible = true;
    }
  };

  let ghostTransparentEnabled = false;
  let ghostTargetOpacity = 0.24;
  const ghostMatCache = new Map<THREE.Material, THREE.Material>();
  const ghostOrigMatByMesh = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const ghostOrigShadowByMesh = new Map<THREE.Mesh, boolean>();
  const ghostOrigOrderByMesh = new Map<THREE.Mesh, number>();
  const ghostDepthProxies: THREE.Mesh[] = [];
  const ghostDepthOnlyMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
  });
  disposableMaterials.push(ghostDepthOnlyMat);

  const applyGhostTransparency = (enabled: boolean, opacity = 0.24) => {
    ghostTransparentEnabled = enabled;
    ghostTargetOpacity = opacity;
    if (root.userData.rb22GhostMaterial) return; // Dedicated time-trial hologram ghost

    const getGhostMat = (mat: THREE.Material): THREE.Material => {
      const existing = ghostMatCache.get(mat);
      if (existing) {
        existing.opacity = opacity;
        return existing;
      }
      const cloned = mat.clone();
      cloned.transparent = true;
      cloned.opacity = opacity;
      cloned.depthWrite = false;
      cloned.depthTest = true;
      cloned.alphaTest = 0;
      cloned.side = THREE.FrontSide;
      if (cloned instanceof THREE.MeshPhysicalMaterial) {
        cloned.clearcoat = 0;
        cloned.clearcoatRoughness = 1;
        cloned.envMapIntensity = 0.22;
        cloned.metalness = 0;
        cloned.roughness = Math.max(cloned.roughness, 0.58);
      } else if (cloned instanceof THREE.MeshStandardMaterial) {
        cloned.envMapIntensity = 0.22;
        cloned.metalness = 0;
        cloned.roughness = Math.max(cloned.roughness, 0.58);
      }
      cloned.needsUpdate = true;
      ghostMatCache.set(mat, cloned);
      disposableMaterials.push(cloned);
      return cloned;
    };

    // Toggle depth-only pre-pass proxies so only the outermost front surface of the car
    // (including tires/rims/discs/bodywork) draws once with ZERO double-alpha stacking.
    const existingProxySet = new Set(ghostDepthProxies);

    const targets: THREE.Mesh[] = [];
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj === shadowMesh) return;
      if (obj.userData.isGhostDepthProxy || existingProxySet.has(obj)) return;
      // Only ghost currently visible parts (skip hidden procedural meshes when RB22 is mounted)
      let p: THREE.Object3D | null = obj;
      let vis = true;
      while (p && p !== root) {
        if (!p.visible) { vis = false; break; }
        p = p.parent;
      }
      if (vis) targets.push(obj);
    });

    if (enabled) {
      for (const obj of targets) {
        if (!ghostOrigMatByMesh.has(obj)) {
          ghostOrigMatByMesh.set(obj, obj.material);
          ghostOrigShadowByMesh.set(obj, obj.castShadow);
          ghostOrigOrderByMesh.set(obj, obj.renderOrder);
        }
        const orig = ghostOrigMatByMesh.get(obj)!;
        obj.material = Array.isArray(orig) ? orig.map(getGhostMat) : getGhostMat(orig);
        obj.castShadow = false;
        obj.renderOrder = 2;

        // Attach a depth-only silhouette proxy inside each mesh if not already attached
        if (!obj.userData.hasGhostDepthProxy) {
          const proxy = new THREE.Mesh(obj.geometry, ghostDepthOnlyMat);
          proxy.userData.isGhostDepthProxy = true;
          proxy.castShadow = false;
          proxy.receiveShadow = false;
          proxy.renderOrder = 1;
          proxy.frustumCulled = obj.frustumCulled;
          obj.add(proxy);
          obj.userData.hasGhostDepthProxy = true;
          ghostDepthProxies.push(proxy);
        }
      }
      for (const proxy of ghostDepthProxies) {
        proxy.visible = true;
      }
    } else {
      for (const [obj, orig] of ghostOrigMatByMesh.entries()) {
        obj.material = orig;
        obj.castShadow = ghostOrigShadowByMesh.get(obj) ?? false;
        obj.renderOrder = ghostOrigOrderByMesh.get(obj) ?? 0;
      }
      for (const proxy of ghostDepthProxies) {
        proxy.visible = false;
      }
    }

    shadowMat.opacity = enabled ? 0.18 : 0.62;
  };

  let interiorVisible = isHero;
  const setInteriorVisible = (visible: boolean) => {
    if (!isHero) return;
    if (interiorVisible === visible) return;
    interiorVisible = visible;
    if (rb22Rig) {
      for (let i = 0; i < rb22Rig.interiorObjects.length; i++) {
        rb22Rig.interiorObjects[i].visible = visible;
      }
    } else if (steeringWheelGroup) {
      steeringWheelGroup.visible = visible;
    }
  };

  const rb22Options = {
    isHero,
    compound,
    maxAnisotropy: assets.maxAnisotropy,
  };

  // Zero-wait synchronous mount when GLB is already cached in memory
  const cachedGltf = getCachedRB22();
  if (cachedGltf) {
    attachRB22(createRB22InstanceFromGltf(cachedGltf, team, effectiveCast, effectiveReceive, rb22Options));
  } else {
    void preloadRB22Model().then((gltf) => {
      if (gltf && !isDisposed && !rb22Rig) {
        attachRB22(createRB22InstanceFromGltf(gltf, team, effectiveCast, effectiveReceive, rb22Options));
      }
    });
  }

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
    ersCharge = 0.8,
    redlineFlash = false,
    deltaMs: number | null = null,
    isDecelerating = false,
  ) => {
    bodyGroup.rotation.x = pitch;
    bodyGroup.rotation.z = roll;

    strobeTimer += dt;
    const strobeOn = Math.floor(strobeTimer * 10) % 2 === 0;
    const rearLit =
      brakeIntensity > 0.08 || isDecelerating || ((harvestFlash || pitLimiter) && strobeOn);

    if (proxyActive && proxyGroup) {
      proxyGroup.rotation.x = pitch;
      proxyGroup.rotation.z = roll;
      for (let i = 0; i < proxyWheelMeshes.length; i++) {
        proxyWheelMeshes[i].rotation.x = wheelSpin;
      }
      return;
    }

    if (rb22Rig) {
      // Drive our procedural wheels & front steering knuckle drums rigidly together
      flPivot.rotation.y = steerAngle;
      frPivot.rotation.y = steerAngle;
      if (rb22Rig.steerFL) rb22Rig.steerFL.rotation.y = steerAngle;
      if (rb22Rig.steerFR) rb22Rig.steerFR.rotation.y = steerAngle;
      flWheel.rotation.x = wheelSpin;
      frWheel.rotation.x = wheelSpin;
      rlWheel.rotation.x = wheelSpin;
      rrWheel.rotation.x = wheelSpin;

      if (rb22Rig.steeringWheel && rb22Rig.steeringWheel.visible) {
        rb22Rig.steeringWheel.rotation.z = Math.max(-1.45, Math.min(1.45, -steerAngle * 3.85));
      }

      const speedRatio = Math.max(0, Math.min(1, speedKmh / 375));
      const flexTarget = speedRatio * 0.032;
      const drsK = 1 - Math.exp(-16 * Math.min(0.05, dt));
      currentFlexRot += (flexTarget - currentFlexRot) * drsK;

      // Animate cached DRS_Flap_Pivot cleanly between 0 (closed) and DRS_OPEN_ANGLE_RAD (open) on ALL cars
      if (rb22Rig.drsPivot) {
        const targetDrs = drsOpen ? DRS_OPEN_ANGLE_RAD : 0;
        const nextDrs = THREE.MathUtils.lerp(rb22Rig.drsPivot.rotation.x, targetDrs, drsK);
        rb22Rig.drsPivot.rotation.x = Math.abs(nextDrs - targetDrs) < 0.002 ? targetDrs : nextDrs;
      } else if (rb22Rig.rearWingFlap && rb22Rig.rearWingFlap.visible) {
        const targetDrs = drsOpen ? DRS_OPEN_ANGLE_RAD : currentFlexRot;
        currentDrsRot += (targetDrs - currentDrsRot) * drsK;
        rb22Rig.rearWingFlap.rotation.x = currentDrsRot;
      }
      if (rb22Rig.frontWingL && rb22Rig.frontWingL.visible) {
        rb22Rig.frontWingL.rotation.x = currentFlexRot * 0.55;
      }
      if (rb22Rig.frontWingR && rb22Rig.frontWingR.visible) {
        rb22Rig.frontWingR.rotation.x = currentFlexRot * 0.55;
      }

      // Dedicated per-car rear brake / rain light illumination (vivid red idle & bright red lit on ALL cars)
      for (let i = 0; i < rb22Rig.rearLightMats.length; i++) {
        const rm = rb22Rig.rearLightMats[i];
        rm.color.setHex(rearLit ? 0xff1e1e : 0xcc1111);
        rm.emissive.setHex(rearLit ? 0xff0000 : 0x880000);
        rm.emissiveIntensity = rearLit ? 3.5 : 0.65;
      }

      // Hero steering wheel LED shift bar (clearled.003) synced to live RPM & redline flash
      if (rb22Rig.clearLedMats.length > 0 && interiorVisible) {
        const ledColorHex = redlineFlash
          ? 0x60a5fa
          : rpmRatio >= 0.72
            ? 0xef4444
            : rpmRatio >= 0.28
              ? 0x22c55e
              : 0x000000;
        const ledIntensity = ledColorHex === 0x000000 ? 0 : redlineFlash ? 2.6 : 1.8;
        for (let i = 0; i < rb22Rig.clearLedMats.length; i++) {
          const lm = rb22Rig.clearLedMats[i];
          lm.color.setHex(ledColorHex === 0x000000 ? 0x1f2937 : ledColorHex);
          lm.emissive.setHex(ledColorHex);
          lm.emissiveIntensity = ledIntensity;
        }
      }

      // Live digital cockpit LCD screen on the real rb.glb steering wheel (only update when visible in FPP)
      if (rb22Rig.steeringScreen && interiorVisible) {
        rb22Rig.steeringScreen.update(gear, speedKmh, rpmRatio, drsOpen, pitLimiter, ersCharge, redlineFlash, deltaMs);
      }
      return;
    }

    // Legacy procedural car fallback intentionally disabled (wait for rb.glb mount)
    return;
  };

  const dispose = () => {
    isDisposed = true;
    rb22Rig?.dispose();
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
    driverHeadGroup,
    sideMirrorGlassMeshes,
    tireSidewallMats: Object.values(assets.tireSidewallByCompound),
    damageParts: damagePartsObj,
    setTireCompound,
    setGhostTransparency: applyGhostTransparency,
    setLodProxy,
    setInteriorVisible,
    updateVisuals,
    dispose,
  };
}

