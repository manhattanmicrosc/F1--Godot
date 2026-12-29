import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SteeringWheelScreen } from './textures';
import type { TeamInfo, TireCompound } from './types';

export interface RB22CarInstance {
  root: THREE.Group;
  steerFL: THREE.Object3D | null;
  steerFR: THREE.Object3D | null;
  wheelFL: THREE.Object3D | null;
  wheelFR: THREE.Object3D | null;
  wheelRL: THREE.Object3D | null;
  wheelRR: THREE.Object3D | null;
  steeringWheel: THREE.Object3D | null;
  steeringScreen: SteeringWheelScreen | null;
  rearWingFlap: THREE.Object3D | null;
  drsPivot: THREE.Group | null;
  frontWingL: THREE.Object3D | null;
  frontWingR: THREE.Object3D | null;
  rearEndplateL: THREE.Object3D | null;
  rearEndplateR: THREE.Object3D | null;
  mirrorL: THREE.Object3D | null;
  mirrorR: THREE.Object3D | null;
  mirrorGlassMeshes: THREE.Mesh[];
  brakeDiscMats: THREE.MeshStandardMaterial[];
  rearLightMats: Array<THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>;
  clearLedMats: Array<THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>;
  interiorObjects: THREE.Object3D[];
  tireCompoundMat: THREE.MeshStandardMaterial | null;
  wheelCenters: {
    fl: THREE.Vector3;
    fr: THREE.Vector3;
    rl: THREE.Vector3;
    rr: THREE.Vector3;
  };
  frontWheelRadius: number;
  rearWheelRadius: number;
  clonedMaterials: THREE.Material[];
  dispose: () => void;
}

interface BuiltRB22Template {
  scene: THREE.Group;
  lcdLocalPos: THREE.Vector3 | null;
  lcdSize: THREE.Vector2;
  lcdQuat: THREE.Quaternion;
  frontDiscIdx: Set<number>;
  wheelCenters: {
    fl: THREE.Vector3;
    fr: THREE.Vector3;
    rl: THREE.Vector3;
    rr: THREE.Vector3;
  };
  frontWheelRadius: number;
  rearWheelRadius: number;
}

// ---------------------------------------------------------------------------
// Easy-to-tweak constants for the one-time player-car movable DRS flap split
// ---------------------------------------------------------------------------
export const FLAP_BOUNDS = {
  rearLengthFrac: 0.12, // rear ~12% of car length (-2.46 .. -1.81) covers full rear wing flap
  topHeightFrac: 0.30,  // top ~30% of car height (~0.85 .. 1.21) captures entire upper flap
  innerWidthFrac: 0.56, // inner ~56% of car width (|x| <= ~0.52 keeps side endplates static)
};

export const HINGE_OFFSET = {
  x: 0,
  y: 0, // relative to extracted flap top edge (flapBox.max.y)
  z: 0, // relative to extracted flap trailing edge (flapBox.min.z)
};

export const DRS_OPEN_ANGLE_RAD = THREE.MathUtils.degToRad(160); // full 180-degree turn when DRS opens

/**
 * One-time helper that unbolts the upper rear wing DRS flap triangles from the
 * player car's static meshes and re-bolts them onto a `DRS_Flap_Pivot` group.
 * Guarded by `carRoot.userData.drsBuilt = true` so chunk switches or restarts
 * never re-run the triangle split. Runs strictly on the player car at startup.
 */
export function buildMovableDRSFlap(carRoot: THREE.Object3D): THREE.Group | null {
  if (carRoot.userData.drsBuilt) {
    const existing = carRoot.getObjectByName('DRS_Flap_Pivot');
    return existing instanceof THREE.Group ? existing : null;
  }

  carRoot.updateMatrixWorld(true);
  const carBox = new THREE.Box3().setFromObject(carRoot);
  if (carBox.isEmpty()) return null;

  const lengthZ = carBox.max.z - carBox.min.z;
  const heightY = carBox.max.y - carBox.min.y;
  const widthX = carBox.max.x - carBox.min.x;
  const centerX = (carBox.min.x + carBox.max.x) * 0.5;

  // Rear ~14% of length, top ~25% of height, inner ~48% of width
  const zMin = carBox.min.z;
  const zMax = carBox.min.z + lengthZ * FLAP_BOUNDS.rearLengthFrac;
  const yMin = carBox.max.y - heightY * FLAP_BOUNDS.topHeightFrac;
  const yMax = carBox.max.y;
  const halfInnerW = widthX * (FLAP_BOUNDS.innerWidthFrac * 0.5);

  const carInvMatrix = new THREE.Matrix4().copy(carRoot.matrixWorld).invert();
  const toCarLocal = new THREE.Matrix4();
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const flapBox = new THREE.Box3();

  interface ExtractedFlapPart {
    material: THREE.Material | THREE.Material[];
    positions: number[];
    normals: number[];
    uvs: number[];
    hasNormal: boolean;
    hasUv: boolean;
    name: string;
    matKind?: unknown;
  }

  const extractedParts: ExtractedFlapPart[] = [];
  const meshesToScan: THREE.Mesh[] = [];

  carRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.userData.isCompoundRing) return;
    if (mesh.userData.rb22MatKind === 'rear_light') return;
    if (mesh.name.toLowerCase().includes('rw_ep_')) return;
    if (mesh.name.toLowerCase().includes('wheel_')) return;
    if (mesh.name.toLowerCase().includes('disc_')) return;
    if (mesh.name.toLowerCase().includes('sw_')) return;
    meshesToScan.push(mesh);
  });

  for (const mesh of meshesToScan) {
    const geo = mesh.geometry;
    const posAttr = geo.getAttribute('position');
    if (!posAttr) continue;

    const nrmAttr = geo.getAttribute('normal');
    const uvAttr = geo.getAttribute('uv');
    const indexAttr = geo.getIndex();
    const triCount = Math.floor((indexAttr ? indexAttr.count : posAttr.count) / 3);
    if (triCount <= 0) continue;

    toCarLocal.multiplyMatrices(carInvMatrix, mesh.matrixWorld);

    const keepIndices: number[] = [];
    const flapPositions: number[] = [];
    const flapNormals: number[] = [];
    const flapUvs: number[] = [];
    let extractedAny = false;

    const nMat = new THREE.Matrix3().getNormalMatrix(toCarLocal);

    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

      vA.set(posAttr.getX(i0), posAttr.getY(i0), posAttr.getZ(i0)).applyMatrix4(toCarLocal);
      vB.set(posAttr.getX(i1), posAttr.getY(i1), posAttr.getZ(i1)).applyMatrix4(toCarLocal);
      vC.set(posAttr.getX(i2), posAttr.getY(i2), posAttr.getZ(i2)).applyMatrix4(toCarLocal);

      centroid.set(
        (vA.x + vB.x + vC.x) / 3,
        (vA.y + vB.y + vC.y) / 3,
        (vA.z + vB.z + vC.z) / 3
      );

      const inFlapZone =
        centroid.z >= zMin &&
        centroid.z <= zMax &&
        centroid.y >= yMin &&
        centroid.y <= yMax &&
        Math.abs(centroid.x - centerX) <= halfInnerW;

      if (inFlapZone) {
        extractedAny = true;
        flapBox.expandByPoint(vA);
        flapBox.expandByPoint(vB);
        flapBox.expandByPoint(vC);

        flapPositions.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z);

        if (nrmAttr) {
          vA.set(nrmAttr.getX(i0), nrmAttr.getY(i0), nrmAttr.getZ(i0)).applyMatrix3(nMat).normalize();
          vB.set(nrmAttr.getX(i1), nrmAttr.getY(i1), nrmAttr.getZ(i1)).applyMatrix3(nMat).normalize();
          vC.set(nrmAttr.getX(i2), nrmAttr.getY(i2), nrmAttr.getZ(i2)).applyMatrix3(nMat).normalize();
          flapNormals.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z);
        }

        if (uvAttr) {
          flapUvs.push(
            uvAttr.getX(i0), uvAttr.getY(i0),
            uvAttr.getX(i1), uvAttr.getY(i1),
            uvAttr.getX(i2), uvAttr.getY(i2)
          );
        }
      } else {
        keepIndices.push(i0, i1, i2);
      }
    }

    if (extractedAny) {
      // Remove extracted flap triangles from static car mesh index buffer (zero overlap / z-fighting)
      geo.setIndex(keepIndices);
      geo.computeBoundingSphere();

      extractedParts.push({
        material: mesh.material,
        positions: flapPositions,
        normals: flapNormals,
        uvs: flapUvs,
        hasNormal: Boolean(nrmAttr),
        hasUv: Boolean(uvAttr),
        name: `drs_flap_${mesh.name || 'part'}`,
        matKind: mesh.userData.rb22MatKind,
      });
    }
  }

  // Mark guarded even if model had no flap triangles in zone so we never rescan
  carRoot.userData.drsBuilt = true;

  if (extractedParts.length === 0 || flapBox.isEmpty()) {
    return null;
  }

  // Position pivot at upper-rear trailing edge of the extracted flap
  const drsPivot = new THREE.Group();
  drsPivot.name = 'DRS_Flap_Pivot';
  drsPivot.position.set(
    (flapBox.min.x + flapBox.max.x) * 0.5 + HINGE_OFFSET.x,
    flapBox.max.y + HINGE_OFFSET.y,
    flapBox.min.z + HINGE_OFFSET.z
  );
  carRoot.add(drsPivot);

  const px = drsPivot.position.x;
  const py = drsPivot.position.y;
  const pz = drsPivot.position.z;

  for (const part of extractedParts) {
    const posArr = new Float32Array(part.positions.length);
    for (let i = 0; i < part.positions.length; i += 3) {
      posArr[i] = part.positions[i] - px;
      posArr[i + 1] = part.positions[i + 1] - py;
      posArr[i + 2] = part.positions[i + 2] - pz;
    }

    const flapGeo = new THREE.BufferGeometry();
    flapGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    if (part.hasNormal && part.normals.length === posArr.length) {
      flapGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(part.normals), 3));
    } else {
      flapGeo.computeVertexNormals();
    }
    if (part.hasUv && part.uvs.length === (posArr.length / 3) * 2) {
      flapGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(part.uvs), 2));
    }

    const flapMesh = new THREE.Mesh(flapGeo, part.material);
    flapMesh.name = part.name;
    flapMesh.castShadow = false;
    flapMesh.receiveShadow = false;
    if (part.matKind !== undefined) {
      flapMesh.userData.rb22MatKind = part.matKind;
    }
    drsPivot.add(flapMesh);
  }

  return drsPivot;
}

const COMPOUND_COLOR: Record<TireCompound, number> = {
  soft: 0xef4444,
  medium: 0xfacc15,
  hard: 0xf8fafc,
  inter: 0x22c55e,
  wet: 0x3b82f6,
};

function resolveRB22Url(): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}models/rb22.glb`;
}

let cachedTemplate: BuiltRB22Template | null = null;
let loadPromise: Promise<BuiltRB22Template | null> | null = null;

// Cache lightweight stripped materials for hero car (zero clearcoat, zero normalMap, low envMapIntensity)
const physicalBaseCache = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();
// Cache ultra-fast MeshLambertMaterial for AI cars (shared across all opponents)
const aiSimpleBaseCache = new WeakMap<THREE.Material, THREE.MeshLambertMaterial>();
const aiTeamColorCache = new Map<string, THREE.MeshLambertMaterial>();
const teamLiveryTexCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates a crisp, cached procedural motorsport livery texture per team so rival cars
 * have real multi-tone aero stripes, racing chevrons, louvers, and panel seams instead of flat color.
 */
function getTeamRB22LiveryTexture(team: TeamInfo): THREE.CanvasTexture {
  const cacheKey = `${team.id}:${team.primaryColor}:${team.secondaryColor}:${team.accentColor}:${team.chassisStyle}`;
  const cached = teamLiveryTexCache.get(cacheKey);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Base automotive coat
  ctx.fillStyle = team.primaryColor;
  ctx.fillRect(0, 0, size, size);

  // Subtle satin/metallic sheen gradient across chassis length
  const sheen = ctx.createLinearGradient(0, 0, size, size);
  sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, size, size);

  // Choose distinct geometric livery motif per team ID
  const id = team.id;
  if (id === 'bmw') {
    // Classic M Motorsport tri-color angled stripes
    const stripes = ['#0066b1', '#1c3d8a', '#e10600'];
    stripes.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(150 + i * 38, 0);
      ctx.lineTo(186 + i * 38, 0);
      ctx.lineTo(66 + i * 38, size);
      ctx.lineTo(30 + i * 38, size);
      ctx.closePath();
      ctx.fill();
    });
  } else if (id === 'lotus' || id === 'ford' || id === 'porsche') {
    // Heritage twin racing center stripes with razor pinstripe borders
    ctx.fillStyle = team.secondaryColor;
    ctx.fillRect(198, 0, 50, size);
    ctx.fillRect(264, 0, 50, size);
    ctx.fillStyle = team.accentColor;
    ctx.fillRect(188, 0, 6, size);
    ctx.fillRect(318, 0, 6, size);
  } else if (id === 'mclaren' || id === 'alpine' || id === 'sauber') {
    // Aggressive wedge aero slash + neon accent blade
    ctx.fillStyle = team.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.62);
    ctx.lineTo(size, size * 0.14);
    ctx.lineTo(size, size * 0.56);
    ctx.lineTo(0, size);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = team.accentColor;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.55);
    ctx.lineTo(size, size * 0.08);
    ctx.lineTo(size, size * 0.14);
    ctx.lineTo(0, size * 0.62);
    ctx.closePath();
    ctx.fill();
  } else if (id === 'audi' || id === 'toyota' || id === 'haas' || id === 'honda') {
    // Bold geometric angled speed blocks
    ctx.fillStyle = team.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(size * 0.42, 0);
    ctx.lineTo(size, 0);
    ctx.lineTo(size, size);
    ctx.lineTo(size * 0.18, size);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = team.accentColor;
    ctx.beginPath();
    ctx.moveTo(size * 0.36, 0);
    ctx.lineTo(size * 0.44, 0);
    ctx.lineTo(size * 0.2, size);
    ctx.lineTo(size * 0.12, size);
    ctx.closePath();
    ctx.fill();
  } else {
    // Sculpted modern Grand Prix sweep (Ferrari, Mercedes, Aston Martin, Williams, RB, Cadillac, Alfa, Andretti)
    ctx.fillStyle = team.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.72);
    ctx.quadraticCurveTo(size * 0.48, size * 0.48, size, size * 0.18);
    ctx.lineTo(size, size * 0.34);
    ctx.quadraticCurveTo(size * 0.52, size * 0.66, 0, size * 0.88);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = team.accentColor;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.69);
    ctx.quadraticCurveTo(size * 0.48, size * 0.45, size, size * 0.15);
    ctx.lineTo(size, size * 0.19);
    ctx.quadraticCurveTo(size * 0.48, size * 0.49, 0, size * 0.73);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle exposed carbon weave band along bottom/edge for real F1 contrast
  ctx.fillStyle = 'rgba(14, 16, 20, 0.32)';
  ctx.fillRect(0, size * 0.84, size, size * 0.16);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 2;
  for (let i = -size; i < size * 2; i += 14) {
    ctx.beginPath();
    ctx.moveTo(i, size * 0.84);
    ctx.lineTo(i + size * 0.16, size);
    ctx.stroke();
  }

  // Crisp cooling louver slits + bodywork panel seams
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(size * 0.28, 0);
  ctx.lineTo(size * 0.24, size);
  ctx.moveTo(size * 0.72, 0);
  ctx.lineTo(size * 0.74, size);
  ctx.stroke();

  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.translate(110 + i * 26, 78);
    ctx.rotate(-0.35);
    ctx.fillRect(0, 0, 8, 34);
    ctx.restore();
  }

  // Crisp white/metallic micro-highlight pinstripe
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  teamLiveryTexCache.set(cacheKey, tex);
  return tex;
}

/** Returns true for hero interior/cockpit objects hidden when driving in TPP mode. */
function isHeroInteriorMesh(meshName: string, matKind: MaterialKind): boolean {
  if (matKind === 'steering' || matKind === 'lcd') return true;
  const n = meshName.toLowerCase();
  if (n.includes('sw_') || n.includes('rb22_live_lcd') || n.includes('clearled') || n.includes('kers_blue')) return true;
  return false;
}

function makeAISimpleMaterial(
  orig: THREE.MeshStandardMaterial,
  overrideColor?: THREE.Color,
  clearMap = false,
  overrideMap?: THREE.Texture | null
): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({
    name: orig.name,
    color: overrideColor ? overrideColor.clone() : orig.color.clone(),
    map: overrideMap !== undefined ? overrideMap : clearMap ? null : orig.map,
    side: orig.side,
    transparent: orig.transparent,
    opacity: orig.opacity,
    alphaTest: orig.alphaTest,
    depthWrite: orig.depthWrite,
  });
  if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
  return m;
}

type MaterialKind =
  | 'rear_light'
  | 'paint'
  | 'secondary'
  | 'detail'
  | 'decals'
  | 'number'
  | 'carbon'
  | 'tire'
  | 'disc'
  | 'wheel_hub'
  | 'glass'
  | 'mirror'
  | 'steering'
  | 'lcd'
  | 'metal'
  | 'other';

function classifyMaterial(name: string): MaterialKind {
  const n = name.toLowerCase();
  if (n.includes('rear_light')) return 'rear_light';
  if (n.includes('disc')) return 'disc';
  if (n.includes('wheel_hub')) return 'wheel_hub';
  if (n.includes('sidewall') || n.includes('tyre') || n.includes('tire') || n.includes('rubber') || n.includes('tread')) {
    return 'tire';
  }
  if (n.includes('gp21_lcd')) return 'lcd';
  if (n.includes('steeringwheel') || n.includes('sw_decals') || n.includes('clearled') || n.includes('kers_blue')) {
    return 'steering';
  }
  if (n.includes('mirror')) return 'mirror';
  if (n.includes('glass') || n.includes('visor')) return 'glass';
  if (n.includes('redbull_decals')) return 'decals';
  if (n.includes('redbull_number')) return 'number';
  if (n.includes('carbon')) return 'carbon';
  if (n.includes('paint')) return 'paint';
  if (n.includes('redbull_color')) return 'secondary';
  if (n.includes('detail')) return 'detail';
  if (n.includes('metal') || n.includes('rim') || n.includes('exhaust') || n.includes('chrome') || n.includes('titanium')) {
    return 'metal';
  }
  return 'other';
}

function upgradeToPhysicalMaterial(
  orig: THREE.MeshStandardMaterial,
  opts?: {
    overrideColor?: THREE.Color;
    overrideMap?: THREE.Texture | null;
    clearMap?: boolean;
    roughness?: number;
    metalness?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    envMapIntensity?: number;
    ior?: number;
    side?: THREE.Side;
    depthWrite?: boolean;
  }
): THREE.MeshStandardMaterial {
  // Integrated-GPU safe material: ALWAYS force clearcoat = 0, normalMap = null, envMapIntensity = 0.3
  const m = new THREE.MeshStandardMaterial({
    name: orig.name,
    color: opts?.overrideColor ? opts.overrideColor.clone() : orig.color.clone(),
    map: opts?.overrideMap !== undefined ? opts.overrideMap : opts?.clearMap ? null : orig.map,
    normalMap: null,
    roughnessMap: null,
    roughness: opts?.roughness ?? Math.max(0.28, orig.roughness),
    metalnessMap: null,
    metalness: opts?.metalness ?? Math.min(0.45, orig.metalness),
    aoMap: null,
    emissive: orig.emissive.clone(),
    emissiveMap: orig.emissiveMap,
    emissiveIntensity: orig.emissiveIntensity,
    alphaMap: orig.alphaMap,
    alphaTest: orig.alphaTest,
    transparent: orig.transparent,
    opacity: orig.opacity,
    side: opts?.side ?? orig.side,
    depthWrite: opts?.depthWrite ?? orig.depthWrite,
    vertexColors: orig.vertexColors,
    envMapIntensity: 0.35,
  });
  if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
  if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return m;
}

interface RawTriMesh {
  name: string;
  material: THREE.Material;
  matKind: MaterialKind;
  positions: Float32Array; // non-indexed xyz * 3 * triCount
  normals: Float32Array;   // non-indexed xyz * 3 * triCount
  uvs: Float32Array | null; // non-indexed uv * 3 * triCount
  triCount: number;
  cx: number;
  cy: number;
  cz: number;
  minX: number; maxX: number;
  minY: number; maxY: number;
  minZ: number; maxZ: number;
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _normalMat = new THREE.Matrix3();

/**
 * Extracts de-quantized world-space Float32 triangles from any glTF mesh
 * (safely handles KHR_mesh_quantization Int16/Int8 normalized attributes).
 */
function extractWorldTriangles(
  mesh: THREE.Mesh,
  offset: THREE.Vector3,
  flipY180: boolean
): RawTriMesh | null {
  const geo = mesh.geometry;
  const posAttr = geo.getAttribute('position');
  if (!posAttr) return null;

  const nrmAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv');
  const index = geo.getIndex();
  const triCount = Math.floor((index ? index.count : posAttr.count) / 3);
  if (triCount <= 0) return null;

  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const matName = mat?.name || '';
  const matKind = classifyMaterial(matName);

  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  const uvs = uvAttr ? new Float32Array(triCount * 6) : null;

  _normalMat.getNormalMatrix(mesh.matrixWorld);
  const wm = mesh.matrixWorld;

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let sx = 0, sy = 0, sz = 0;

  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) {
      const vi = index ? index.getX(t * 3 + k) : t * 3 + k;
      _v.set(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi)).applyMatrix4(wm);
      let x = _v.x - offset.x;
      const y = _v.y - offset.y;
      let z = _v.z - offset.z;
      if (flipY180) {
        x = -x;
        z = -z;
      }

      const o = t * 9 + k * 3;
      positions[o] = x;
      positions[o + 1] = y;
      positions[o + 2] = z;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      sx += x; sy += y; sz += z;

      if (nrmAttr) {
        _n.set(nrmAttr.getX(vi), nrmAttr.getY(vi), nrmAttr.getZ(vi)).applyMatrix3(_normalMat).normalize();
        normals[o] = flipY180 ? -_n.x : _n.x;
        normals[o + 1] = _n.y;
        normals[o + 2] = flipY180 ? -_n.z : _n.z;
      } else {
        normals[o] = 0;
        normals[o + 1] = 1;
        normals[o + 2] = 0;
      }

      if (uvs && uvAttr) {
        const uo = t * 6 + k * 2;
        uvs[uo] = uvAttr.getX(vi);
        uvs[uo + 1] = uvAttr.getY(vi);
      }
    }
  }
  const invV = 1 / (triCount * 3);
  return {
    name: (mesh.parent?.name || '').toLowerCase() === 'rear_flap' ? 'rear_flap' : mesh.name,
    material: mat,

    matKind,
    positions,
    normals,
    uvs,
    triCount,
    cx: sx * invV,
    cy: sy * invV,
    cz: sz * invV,
    minX, maxX, minY, maxY, minZ, maxZ,
  };
}

function buildGeometrySubset(
  src: RawTriMesh,
  triIndices: number[],
  pivotX = 0,
  pivotY = 0,
  pivotZ = 0,
  rotateZ = 0
): THREE.BufferGeometry | null {
  const n = triIndices.length;
  if (n === 0) return null;
  const pos = new Float32Array(n * 9);
  const nrm = new Float32Array(n * 9);
  const uv = src.uvs ? new Float32Array(n * 6) : null;
  const hasRotZ = Math.abs(rotateZ) > 1e-5;
  const cz = hasRotZ ? Math.cos(rotateZ) : 1;
  const sz = hasRotZ ? Math.sin(rotateZ) : 0;

  for (let i = 0; i < n; i++) {
    const t = triIndices[i];
    const sO = t * 9;
    const dO = i * 9;
    for (let k = 0; k < 3; k++) {
      const k3 = k * 3;
      const lx = src.positions[sO + k3] - pivotX;
      const ly = src.positions[sO + k3 + 1] - pivotY;
      const lz = src.positions[sO + k3 + 2] - pivotZ;
      if (hasRotZ) {
        pos[dO + k3] = lx * cz - ly * sz;
        pos[dO + k3 + 1] = lx * sz + ly * cz;
        pos[dO + k3 + 2] = lz;
        const nx = src.normals[sO + k3];
        const ny = src.normals[sO + k3 + 1];
        nrm[dO + k3] = nx * cz - ny * sz;
        nrm[dO + k3 + 1] = nx * sz + ny * cz;
        nrm[dO + k3 + 2] = src.normals[sO + k3 + 2];
      } else {
        pos[dO + k3] = lx;
        pos[dO + k3 + 1] = ly;
        pos[dO + k3 + 2] = lz;
        nrm[dO + k3] = src.normals[sO + k3];
        nrm[dO + k3 + 1] = src.normals[sO + k3 + 1];
        nrm[dO + k3 + 2] = src.normals[sO + k3 + 2];
      }
    }
    if (uv && src.uvs) {
      const sU = t * 6;
      const dU = i * 6;
      for (let j = 0; j < 6; j++) uv[dU + j] = src.uvs[sU + j];
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  return m;
}

/**
 * Builds the rigged, articulated 2026 RB22 template ONCE from the raw uploaded
 * Meshopt-compressed rb22.glb so all 28 cars share GPU buffers & WebP textures.
 */
function buildRiggedTemplateFromGltf(gltf: GLTF): BuiltRB22Template {
  gltf.scene.updateMatrixWorld(true);

  const rawMeshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) rawMeshes.push(o as THREE.Mesh);
  });

  // Pass 1: find true car center & ground Y (supports cleaned GLB without tires via discs.007)
  const fullBox = new THREE.Box3();
  const tireBox = new THREE.Box3();
  const discBox = new THREE.Box3();
  const tmpV = new THREE.Vector3();
  let swZSum = 0, swZCnt = 0;
  let rearLightMinZ = Infinity;

  for (const m of rawMeshes) {
    const pos = m.geometry.getAttribute('position');
    if (!pos) continue;
    const matName = ((Array.isArray(m.material) ? m.material[0] : m.material)?.name || '').toLowerCase();
    const isTire = matName.includes('sidewall') || matName.includes('wheel_hub');
    const isDisc = matName.includes('disc');
    const isSteering = matName.includes('steeringwheel');
    const isRearLight = matName.includes('rear_light');
    const step = Math.max(1, Math.floor(pos.count / 2500));
    for (let i = 0; i < pos.count; i += step) {
      tmpV.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m.matrixWorld);
      fullBox.expandByPoint(tmpV);
      if (isTire) tireBox.expandByPoint(tmpV);
      if (isDisc) discBox.expandByPoint(tmpV);
      if (isSteering) {
        swZSum += tmpV.z;
        swZCnt++;
      }
      if (isRearLight && tmpV.z < rearLightMinZ) {
        rearLightMinZ = tmpV.z;
      }
    }
  }

  const centerX = (fullBox.min.x + fullBox.max.x) * 0.5;
  const centerZ = !tireBox.isEmpty()
    ? (tireBox.min.z + tireBox.max.z) * 0.5
    : !discBox.isEmpty()
      ? (discBox.min.z + discBox.max.z) * 0.5
      : (fullBox.min.z + fullBox.max.z) * 0.5;
  // Ground Y: if tires are absent, seat brake-disc center at procedural wheel radius (0.355 m)
  const minY = !tireBox.isEmpty()
    ? tireBox.min.y
    : !discBox.isEmpty()
      ? (discBox.min.y + discBox.max.y) * 0.5 - 0.355
      : fullBox.min.y;
  const offset = new THREE.Vector3(centerX, minY, centerZ);

  // Confirm +Z is the front nose unambiguously
  let flipY180 = false;
  if (swZCnt > 0 && Number.isFinite(rearLightMinZ)) {
    const swZ = swZSum / swZCnt;
    flipY180 = swZ < rearLightMinZ;
  } else if (fullBox.max.z - centerZ < centerZ - fullBox.min.z) {
    flipY180 = true;
  }

  // Pass 2: de-quantize all meshes into car-space Float32 triangles
  const extracted: RawTriMesh[] = [];
  for (const m of rawMeshes) {
    const raw = extractWorldTriangles(m, offset, flipY180);
    if (raw) extracted.push(raw);
  }

  // Pass 2b: level any baked-in export pitch (e.g. rb.glb root exported at -90.6 deg)
  // so front and rear wheel hubs & brake drums share the exact same height (Y = 0.355m).
  const discMeshesForLevel = extracted.filter((r) => r.matKind === 'disc');
  if (discMeshesForLevel.length > 0) {
    let fYSum = 0, fZSum = 0, fCnt = 0;
    let rYSum = 0, rZSum = 0, rCnt = 0;
    for (const dm of discMeshesForLevel) {
      const p = dm.positions;
      const vc = dm.triCount * 3;
      for (let i = 0; i < vc; i++) {
        const o = i * 3;
        const vy = p[o + 1];
        const vz = p[o + 2];
        if (vz >= 0) {
          fYSum += vy; fZSum += vz; fCnt++;
        } else {
          rYSum += vy; rZSum += vz; rCnt++;
        }
      }
    }
    if (fCnt > 0 && rCnt > 0) {
      const fY = fYSum / fCnt;
      const fZ = fZSum / fCnt;
      const rY = rYSum / rCnt;
      const rZ = rZSum / rCnt;
      const dz = fZ - rZ;
      if (dz > 1.0) {
        const levelPitch = Math.atan2(fY - rY, dz);
        if (Math.abs(levelPitch) > 0.0005 && Math.abs(levelPitch) < 0.08) {
          const midY = (fY + rY) * 0.5;
          const midZ = (fZ + rZ) * 0.5;
          const cP = Math.cos(levelPitch);
          const sP = Math.sin(levelPitch);
          const yShift = 0.355 - midY;
          for (const raw of extracted) {
            const p = raw.positions;
            const n = raw.normals;
            const vc = raw.triCount * 3;
            let minY = Infinity, maxY = -Infinity;
            let minZ = Infinity, maxZ = -Infinity;
            let sy = 0, sz = 0;
            for (let i = 0; i < vc; i++) {
              const o = i * 3;
              const dy = p[o + 1] - midY;
              const dzp = p[o + 2] - midZ;
              // rotateX(+theta): y' = y*cos - z*sin, z' = y*sin + z*cos
              const ny = midY + dy * cP - dzp * sP + yShift;
              const nz = midZ + dy * sP + dzp * cP;
              p[o + 1] = ny;
              p[o + 2] = nz;
              if (ny < minY) minY = ny;
              if (ny > maxY) maxY = ny;
              if (nz < minZ) minZ = nz;
              if (nz > maxZ) maxZ = nz;
              sy += ny;
              sz += nz;

              const nry = n[o + 1];
              const nrz = n[o + 2];
              n[o + 1] = nry * cP - nrz * sP;
              n[o + 2] = nry * sP + nrz * cP;
            }
            raw.minY = minY;
            raw.maxY = maxY;
            raw.minZ = minZ;
            raw.maxZ = maxZ;
            raw.cy = vc > 0 ? sy / vc : raw.cy;
            raw.cz = vc > 0 ? sz / vc : raw.cz;
          }
        }
      }
    }
  }

  // Pass 3: compute exact 4 wheel axle centers from outer tire mesh or brake discs (discs.007)
  type QuadKey = 'fl' | 'fr' | 'rl' | 'rr';
  const tireMeshes = extracted.filter((r) => r.matKind === 'tire');
  const outerTireMesh = tireMeshes.reduce<RawTriMesh | null>(
    (best, r) => (!best || r.triCount > best.triCount ? r : best),
    null
  );
  const centerSourceMeshes = outerTireMesh
    ? [outerTireMesh]
    : extracted.filter((r) => r.matKind === 'wheel_hub').length > 0
      ? extracted.filter((r) => r.matKind === 'wheel_hub')
      : extracted.filter((r) => r.matKind === 'disc');

  const wheelBoxes: Record<QuadKey, THREE.Box3> = {
    fl: new THREE.Box3(),
    fr: new THREE.Box3(),
    rl: new THREE.Box3(),
    rr: new THREE.Box3(),
  };

  for (const raw of centerSourceMeshes) {
    const p = raw.positions;
    const vertCount = raw.triCount * 3;
    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const vx = p[o];
      const vy = p[o + 1];
      const vz = p[o + 2];
      const key: QuadKey = vz >= 0 ? (vx >= 0 ? 'fl' : 'fr') : (vx >= 0 ? 'rl' : 'rr');
      wheelBoxes[key].expandByPoint(tmpV.set(vx, vy, vz));
    }
  }

  const wheelCenters: Record<QuadKey, THREE.Vector3> = {
    fl: new THREE.Vector3(0.77, 0.35, 1.7),
    fr: new THREE.Vector3(-0.77, 0.35, 1.7),
    rl: new THREE.Vector3(0.74, 0.35, -1.7),
    rr: new THREE.Vector3(-0.74, 0.35, -1.7),
  };
  const wheelCamberRad: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
  const wheelLocalOuterX: Record<QuadKey, number> = { fl: 0.16, fr: 0.16, rl: 0.20, rr: 0.20 };
  let frontWheelRadius = 0.35;
  let rearWheelRadius = 0.35;
  (['fl', 'fr', 'rl', 'rr'] as QuadKey[]).forEach((k) => {
    const b = wheelBoxes[k];
    if (!b.isEmpty()) {
      b.getCenter(wheelCenters[k]);
      // Pull tire center slightly inboard when derived from thin brake discs so the inner sidewall sits flush against the drum
      if (!outerTireMesh) {
        const inwardShift = k === 'fl' || k === 'fr' ? 0.0578 : 0.058;
        wheelCenters[k].x += wheelCenters[k].x >= 0 ? -inwardShift : inwardShift;
      }
    }
  });


  if (outerTireMesh) {
    const p = outerTireMesh.positions;
    const vertCount = outerTireMesh.triCount * 3;
    const topMaxAbsX: Record<QuadKey, number> = { fl: -Infinity, fr: -Infinity, rl: -Infinity, rr: -Infinity };
    const botMaxAbsX: Record<QuadKey, number> = { fl: -Infinity, fr: -Infinity, rl: -Infinity, rr: -Infinity };
    const topYSum: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    const topCnt: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    const botYSum: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    const botCnt: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };

    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const vx = p[o];
      const vy = p[o + 1];
      const vz = p[o + 2];
      const k: QuadKey = vz >= 0 ? (vx >= 0 ? 'fl' : 'fr') : (vx >= 0 ? 'rl' : 'rr');
      const b = wheelBoxes[k];
      if (b.isEmpty()) continue;
      const halfY = (b.max.y - b.min.y) * 0.5;
      const cy = wheelCenters[k].y;
      const absX = Math.abs(vx);
      if (vy > cy + halfY * 0.78) {
        if (absX > topMaxAbsX[k]) topMaxAbsX[k] = absX;
        topYSum[k] += vy;
        topCnt[k]++;
      } else if (vy < cy - halfY * 0.78) {
        if (absX > botMaxAbsX[k]) botMaxAbsX[k] = absX;
        botYSum[k] += vy;
        botCnt[k]++;
      }
    }

    (['fl', 'fr', 'rl', 'rr'] as QuadKey[]).forEach((k) => {
      if (topCnt[k] > 0 && botCnt[k] > 0) {
        const sgn = k === 'fl' || k === 'rl' ? 1 : -1;
        const dx = sgn * (topMaxAbsX[k] - botMaxAbsX[k]);
        const dy = topYSum[k] / topCnt[k] - botYSum[k] / botCnt[k];
        // Three.js rotateZ(+theta) moves (0, +1, 0) -> (-sin(theta), cos(theta), 0)
        const angle = Math.atan2(-dx, dy);
        wheelCamberRad[k] = Math.abs(angle) > 0.004 && Math.abs(angle) < 0.14 ? angle : 0;
      }
    });

    // Compute true un-cambered radius & outer sidewall X offset for Pirelli compound rings
    const maxAbsLocalX: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    const maxRadYZ: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const vx = p[o];
      const vy = p[o + 1];
      const vz = p[o + 2];
      const k: QuadKey = vz >= 0 ? (vx >= 0 ? 'fl' : 'fr') : (vx >= 0 ? 'rl' : 'rr');
      const wc = wheelCenters[k];
      const cam = -wheelCamberRad[k];
      const cA = Math.cos(cam);
      const sA = Math.sin(cam);
      const dx = vx - wc.x;
      const dy = vy - wc.y;
      const dz = vz - wc.z;
      const lx = dx * cA - dy * sA;
      const ly = dx * sA + dy * cA;
      const rYZ = Math.hypot(ly, dz);
      if (rYZ > maxRadYZ[k]) maxRadYZ[k] = rYZ;
      if (Math.abs(lx) > maxAbsLocalX[k]) maxAbsLocalX[k] = Math.abs(lx);
    }
    (['fl', 'fr', 'rl', 'rr'] as QuadKey[]).forEach((k) => {
      if (maxAbsLocalX[k] > 0.05) wheelLocalOuterX[k] = maxAbsLocalX[k];
    });
    if (maxRadYZ.fl > 0.25) frontWheelRadius = maxRadYZ.fl;
    if (maxRadYZ.rl > 0.25) rearWheelRadius = maxRadYZ.rl;
  }

  // Measure overall chassis bounds to set accurate aero split thresholds
  const carMinZ = Math.min(...extracted.map((r) => r.minZ));
  const carMaxZ = Math.max(...extracted.map((r) => r.maxZ));
  const carMaxY = Math.max(...extracted.map((r) => r.maxY));
  const rearWingZ = carMinZ + 0.72;
  const rearFlapZ = carMinZ + 0.62;
  const frontWingZ = Math.max(wheelCenters.fl.z + 0.52, carMaxZ - 0.85);
  const rearEndplateX = 0.525;
  const rearFlapY = 0.76;
  const frontWingMaxY = 0.44;

  // Steering wheel pivot from redbull_steeringwheel.004 centroid
  let swPivot = new THREE.Vector3(0, 0.58, 0.72);
  let lcdLocalPos: THREE.Vector3 | null = null;
  const lcdSize = new THREE.Vector2(0.088, 0.046);
  const lcdQuat = new THREE.Quaternion();

  for (const raw of extracted) {
    if (raw.matKind === 'steering' && raw.material.name.toLowerCase().includes('steeringwheel')) {
      swPivot.set(raw.cx, raw.cy, raw.cz);
    }
    if (raw.matKind === 'lcd') {
      const w = Math.max(0.06, raw.maxX - raw.minX);
      const h = Math.max(0.032, Math.hypot(raw.maxY - raw.minY, raw.maxZ - raw.minZ));
      lcdSize.set(w * 0.96, h * 0.94);
      lcdLocalPos = new THREE.Vector3(raw.cx, raw.cy, raw.cz);
      // Construct strictly upright right-handed basis facing the driver (-Z)
      const forward = new THREE.Vector3(raw.normals[0], raw.normals[1], raw.normals[2]).normalize();
      if (forward.lengthSq() < 1e-4) forward.set(0, 0, -1);
      if (forward.z > 0) forward.negate();
      const worldUp = Math.abs(forward.y) > 0.98 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(worldUp, forward).normalize();
      const up = new THREE.Vector3().crossVectors(forward, right).normalize();
      const basis = new THREE.Matrix4().makeBasis(right, up, forward);
      lcdQuat.setFromRotationMatrix(basis);
    }
  }

  // Procedural wheels from carBuilder.ts replace RB22 tires/hubs/compound rings on all cars

  // Create articulated scene hierarchy
  const root = new THREE.Group();
  root.name = 'rb22_rigged_root';

  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'chassis';
  root.add(chassisGroup);

  const steerFL = new THREE.Group();
  steerFL.name = 'steer_fl';
  steerFL.position.copy(wheelCenters.fl);
  root.add(steerFL);

  const steerFR = new THREE.Group();
  steerFR.name = 'steer_fr';
  steerFR.position.copy(wheelCenters.fr);
  root.add(steerFR);

  const camberFL = new THREE.Group();
  camberFL.name = 'camber_fl';
  camberFL.rotation.z = wheelCamberRad.fl;
  steerFL.add(camberFL);

  const camberFR = new THREE.Group();
  camberFR.name = 'camber_fr';
  camberFR.rotation.z = wheelCamberRad.fr;
  steerFR.add(camberFR);

  const camberRL = new THREE.Group();
  camberRL.name = 'camber_rl';
  camberRL.position.copy(wheelCenters.rl);
  camberRL.rotation.z = wheelCamberRad.rl;
  root.add(camberRL);

  const camberRR = new THREE.Group();
  camberRR.name = 'camber_rr';
  camberRR.position.copy(wheelCenters.rr);
  camberRR.rotation.z = wheelCamberRad.rr;
  root.add(camberRR);

  const wheelFL = new THREE.Group();
  wheelFL.name = 'wheel_fl';
  camberFL.add(wheelFL);

  const wheelFR = new THREE.Group();
  wheelFR.name = 'wheel_fr';
  camberFR.add(wheelFR);

  const wheelRL = new THREE.Group();
  wheelRL.name = 'wheel_rl';
  camberRL.add(wheelRL);

  const wheelRR = new THREE.Group();
  wheelRR.name = 'wheel_rr';
  camberRR.add(wheelRR);

  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.name = 'steering_wheel';
  steeringWheelGroup.position.copy(swPivot);
  root.add(steeringWheelGroup);

  const rearFlapPivot = new THREE.Vector3(0, 0.89, rearFlapZ - 0.11);
  const rearWingFlap = new THREE.Group();
  rearWingFlap.name = 'rear_wing_flap';
  rearWingFlap.position.copy(rearFlapPivot);
  root.add(rearWingFlap);

  const fwPivotL = new THREE.Vector3(0.32, 0.16, frontWingZ + 0.05);
  const fwPivotR = new THREE.Vector3(-0.32, 0.16, frontWingZ + 0.05);
  const frontWingL = new THREE.Group();
  frontWingL.name = 'front_wing_l';
  frontWingL.position.copy(fwPivotL);
  root.add(frontWingL);

  const frontWingR = new THREE.Group();
  frontWingR.name = 'front_wing_r';
  frontWingR.position.copy(fwPivotR);
  root.add(frontWingR);

  const rwePivotL = new THREE.Vector3(0.49, 0.62, rearWingZ - 0.18);
  const rwePivotR = new THREE.Vector3(-0.49, 0.62, rearWingZ - 0.18);
  const rearEndplateL = new THREE.Group();
  rearEndplateL.name = 'rear_endplate_l';
  rearEndplateL.position.copy(rwePivotL);
  root.add(rearEndplateL);

  const rearEndplateR = new THREE.Group();
  rearEndplateR.name = 'rear_endplate_r';
  rearEndplateR.position.copy(rwePivotR);
  root.add(rearEndplateR);

  const mirrorL = new THREE.Group();
  mirrorL.name = 'mirror_l';
  root.add(mirrorL);
  const mirrorR = new THREE.Group();
  mirrorR.name = 'mirror_r';
  root.add(mirrorR);
  const rearFlapParts = extracted.filter((r) => (r.name || '').toLowerCase() === 'rear_flap');
  let flapHinge: THREE.Vector3 | null = null;
  if (rearFlapParts.length > 0) {
    let minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const part of rearFlapParts) {
      const p = part.positions;
      const vc = part.triCount * 3;
      for (let i = 0; i < vc; i++) {
        const vy = p[i * 3 + 1];
        const vz = p[i * 3 + 2];
        if (vz < carMinZ + 0.75 && vy > 0.65) {
          if (vy < minY) minY = vy;
          if (vy > maxY) maxY = vy;
          if (vz < minZ) minZ = vz;
          if (vz > maxZ) maxZ = vz;
        }
      }
    }
    // Pivot right at the bottom leading edge so an 80° turn lifts strictly upward (+Y)
    // Center Y and center Z pivot flips the slanted flap in-place into a flat horizontal wing above the mainplane
    // Slightly higher (+Y) and forward (+Z toward nose) pivot places the open flat wing higher and closer to the nose
    const midY = Number.isFinite(minY) && Number.isFinite(maxY) ? (minY + maxY) * 0.5 : 0.94;
    const midZ = Number.isFinite(minZ) && Number.isFinite(maxZ) ? (minZ + maxZ) * 0.5 : carMinZ + 0.11;
    const hingeY = midY + 0.035; // Increase for more height after rotation (e.g., 0.04 or 0.05)
    const hingeZ = Math.min(midZ + 0.03, Number.isFinite(minZ) ? minZ + 0.14 : carMinZ + 0.14); // Toward nose (+Z)
    flapHinge = new THREE.Vector3(0, hingeY, hingeZ);
  }

  const wheelGroups: Record<QuadKey, THREE.Group> = {

    fl: wheelFL,
    fr: wheelFR,
    rl: wheelRL,
    rr: wheelRR,
  };
  const discParents: Record<QuadKey, THREE.Group> = {
    fl: camberFL,
    fr: camberFR,
    rl: camberRL,
    rr: camberRR,
  };

  // Pass 4: split triangles into the exact articulated node groups
  const frontDiscIdx = new Set<number>();
  let separatedDrsPivot: THREE.Group | null = null;

  for (const raw of extracted) {
    const p = raw.positions;
    const rawNameLower = (raw.name || '').toLowerCase();
    const matNameLower = (raw.material?.name || '').toLowerCase();
    const szX = raw.maxX - raw.minX;
    const szY = raw.maxY - raw.minY;
    const szZ = raw.maxZ - raw.minZ;

    // 4a-0. Remove yellow T-cam pod sitting on top of the roof scoop (Object_24.001 / redbull_color.001)
    const isRoofScoopYellowPod =
      rawNameLower.includes('object_24') ||
      matNameLower.includes('redbull_color') ||
      (raw.cy > carMaxY - 0.08 &&
        szY < 0.12 &&
        szX < 0.42 &&
        szZ < 0.35 &&
        Math.abs(raw.cx) < 0.10 &&
        raw.cz < 0.0 &&
        raw.cz > carMinZ + 1.0);
    if (isRoofScoopYellowPod) {
      continue;
    }

    // 4a. Skip RB22 tires, wheel hubs, and brake discs — replaced by our procedural wheels on all cars
    if (raw.matKind === 'tire' || raw.matKind === 'wheel_hub' || raw.matKind === 'disc') {
      continue;
    }

    // 4a-1. Auto-detect compact front-left & front-right wheel drums and mount them inside steer knuckles
    const isCompactDrum =
      szX > 0.08 && szX < 0.38 && szY > 0.25 && szY < 0.65 && szZ > 0.25 && szZ < 0.65;
    if (isCompactDrum) {
      const distFL = Math.hypot(raw.cy - wheelCenters.fl.y, raw.cz - wheelCenters.fl.z);
      const distFR = Math.hypot(raw.cy - wheelCenters.fr.y, raw.cz - wheelCenters.fr.z);
      if (raw.cx > 0.35 && distFL < 0.28) {
        const idxs = Array.from({ length: raw.triCount }, (_, i) => i);
        const geo = buildGeometrySubset(raw, idxs, raw.cx, raw.cy, raw.cz);
        if (geo) {
          const drumGroup = new THREE.Group();
          drumGroup.name = 'drum_fl_centered';
          drumGroup.position.set(
            raw.cx - wheelCenters.fl.x,
            raw.cy - wheelCenters.fl.y,
            raw.cz - wheelCenters.fl.z
          );
          const dm = makeMesh(geo, raw.material, `drum_fl_${raw.name}`);
          dm.userData.rb22MatKind = raw.matKind;
          drumGroup.add(dm);
          steerFL.add(drumGroup);
        }
        continue;
      }
      if (raw.cx < -0.35 && distFR < 0.28) {
        const idxs = Array.from({ length: raw.triCount }, (_, i) => i);
        const geo = buildGeometrySubset(raw, idxs, raw.cx, raw.cy, raw.cz);
        if (geo) {
          const drumGroup = new THREE.Group();
          drumGroup.name = 'drum_fr_centered';
          drumGroup.position.set(
            raw.cx - wheelCenters.fr.x,
            raw.cy - wheelCenters.fr.y,
            raw.cz - wheelCenters.fr.z
          );
          const dm = makeMesh(geo, raw.material, `drum_fr_${raw.name}`);
          dm.userData.rb22MatKind = raw.matKind;
          drumGroup.add(dm);
          steerFR.add(drumGroup);
        }
        continue;
      }
    }

    // 4a-2. Auto-detect separated rear wing DRS flap (rear-top elevated wide mesh, e.g. Object_8.003)
        // 4a-2. Detect separated rear_wing DRS flap by name or rear-top bounds, pivoting in-place so 180° flip stays tucked between endplates
       // 4a-2. Hardcoded exact node name detection for the movable DRS flap ("rear_flap")
    const isSeparatedRearFlap = rawNameLower === 'rear_flap';

    if (isSeparatedRearFlap && flapHinge) {
      if (!separatedDrsPivot) {
        separatedDrsPivot = new THREE.Group();
        separatedDrsPivot.name = 'DRS_Flap_Pivot';
        separatedDrsPivot.position.copy(flapHinge);
        root.add(separatedDrsPivot);
      }
      const idxs = Array.from({ length: raw.triCount }, (_, i) => i);
      const geo = buildGeometrySubset(raw, idxs, flapHinge.x, flapHinge.y, flapHinge.z);
      if (geo) {
        const fm = makeMesh(geo, raw.material, `drs_flap_${raw.name}`);
        fm.userData.rb22MatKind = raw.matKind;
        separatedDrsPivot.add(fm);
      }
      continue;
    }

    // 4b. Steering wheel assembly (only meshes located in the cockpit steering zone)
      // 4b. Steering wheel assembly (only meshes centered in the cockpit steering zone)
    const isSteeringAssembly =
      raw.matKind === 'steering' ||
      raw.matKind === 'lcd' ||
      (Math.abs(raw.cx) < 0.12 &&
        raw.cz > 0.56 &&
        raw.cz < 0.88 &&
        raw.cy > 0.50 &&
        raw.cy < 0.78 &&
        Math.abs(raw.maxX - raw.minX) < 0.36);

    if (isSteeringAssembly) {
      const idxs = Array.from({ length: raw.triCount }, (_, i) => i);
      const geo = buildGeometrySubset(raw, idxs, swPivot.x, swPivot.y, swPivot.z);
      if (geo) {
        const m = makeMesh(geo, raw.material, `sw_${raw.name}`);
        m.userData.rb22MatKind = raw.matKind;
        steeringWheelGroup.add(m);
      }
      continue;
    }

    // 4c. Rear mirror glass split left/right for live mirror rendering
    if (raw.matKind === 'mirror') {
      const leftIdx: number[] = [];
      const rightIdx: number[] = [];
      for (let t = 0; t < raw.triCount; t++) {
        const o = t * 9;
        const cx = (p[o] + p[o + 3] + p[o + 6]) / 3;
        if (cx >= 0) leftIdx.push(t);
        else rightIdx.push(t);
      }
      const lGeo = buildGeometrySubset(raw, leftIdx);
      if (lGeo) {
        const lm = makeMesh(lGeo, raw.material, 'mirror_glass_l');
        lm.userData.rb22MatKind = 'mirror';
        mirrorL.add(lm);
      }
      const rGeo = buildGeometrySubset(raw, rightIdx);
      if (rGeo) {
        const rm = makeMesh(rGeo, raw.material, 'mirror_glass_r');
        rm.userData.rb22MatKind = 'mirror';
        mirrorR.add(rm);
      }
      continue;
    }

    // 4d. Rear rain/ERS strobe light stays whole on chassis
    if (raw.matKind === 'rear_light') {
      const idxs = Array.from({ length: raw.triCount }, (_, i) => i);
      const geo = buildGeometrySubset(raw, idxs);
      if (geo) {
        const m = makeMesh(geo, raw.material, 'rear_light');
        m.userData.rb22MatKind = 'rear_light';
        chassisGroup.add(m);
      }
      continue;
    }

    // 4e. Aero body split: rear DRS flap, rear endplates L/R, front wing L/R, and chassis
    const canSplitAero =
      raw.matKind === 'paint' ||
      raw.matKind === 'carbon' ||
      raw.matKind === 'detail' ||
      raw.matKind === 'decals' ||
      raw.matKind === 'secondary' ||
      raw.matKind === 'other';

    if (!canSplitAero) {
      const idxs = Array.from({ length: raw.triCount }, (_, i) => i);
      const geo = buildGeometrySubset(raw, idxs);
      if (geo) {
        const m = makeMesh(geo, raw.material, `body_${raw.name}`);
        m.userData.rb22MatKind = raw.matKind;
        chassisGroup.add(m);
      }
      continue;
    }

    const bRweL: number[] = [];
    const bRweR: number[] = [];
    const bFwL: number[] = [];
    const bFwR: number[] = [];
    const bBody: number[] = [];

    for (let t = 0; t < raw.triCount; t++) {
      const o = t * 9;
      const cx = (p[o] + p[o + 3] + p[o + 6]) / 3;
      const cy = (p[o + 1] + p[o + 4] + p[o + 7]) / 3;
      const cz = (p[o + 2] + p[o + 5] + p[o + 8]) / 3;

      if (cz < rearWingZ && cy > 0.36 && Math.abs(cx) > rearEndplateX) {
        if (cx >= 0) bRweL.push(t);
        else bRweR.push(t);
      } else if (cz > frontWingZ && cy < frontWingMaxY && Math.abs(cx) > 0.14) {
        if (cx >= 0) bFwL.push(t);
        else bFwR.push(t);
      } else {
        bBody.push(t);
      }
    }

    const addPart = (idxs: number[], parent: THREE.Group, px: number, py: number, pz: number, label: string) => {
      const geo = buildGeometrySubset(raw, idxs, px, py, pz);
      if (!geo) return;
      const m = makeMesh(geo, raw.material, `${label}_${raw.name}`);
      m.userData.rb22MatKind = raw.matKind;
      parent.add(m);
    };

    // Upper rear wing flap stays in static chassis here; buildMovableDRSFlap() extracts it ONCE at startup
    addPart(bRweL, rearEndplateL, rwePivotL.x, rwePivotL.y, rwePivotL.z, 'rw_ep_l');
    addPart(bRweR, rearEndplateR, rwePivotR.x, rwePivotR.y, rwePivotR.z, 'rw_ep_r');
    addPart(bFwL, frontWingL, fwPivotL.x, fwPivotL.y, fwPivotL.z, 'fw_l');
    addPart(bFwR, frontWingR, fwPivotR.x, fwPivotR.y, fwPivotR.z, 'fw_r');
    addPart(bBody, chassisGroup, 0, 0, 0, 'chassis');
  }

  if (separatedDrsPivot) {
    root.userData.drsBuilt = true;
  }

  const localLcdOffset = lcdLocalPos
    ? lcdLocalPos.clone().sub(swPivot).add(new THREE.Vector3(0, 0, -0.0035))
    : null;

  return {
    scene: root,
    lcdLocalPos: localLcdOffset,
    lcdSize,
    lcdQuat,
    frontDiscIdx,
    wheelCenters: {
      fl: wheelCenters.fl.clone(),
      fr: wheelCenters.fr.clone(),
      rl: wheelCenters.rl.clone(),
      rr: wheelCenters.rr.clone(),
    },
    frontWheelRadius,
    rearWheelRadius,
  };
}

/**
 * Loads and rigs the uploaded rb22.glb ONCE using MeshoptDecoder, caching the
 * shared articulated template so all 28 cars share GPU buffers and WebP textures.
 */
export function preloadRB22Model(): Promise<BuiltRB22Template | null> {
  if (cachedTemplate) return Promise.resolve(cachedTemplate);
  if (loadPromise) return loadPromise;

  const url = resolveRB22Url();
  loadPromise = (async (): Promise<BuiltRB22Template | null> => {
    try {
      const probe = await fetch(url, { method: 'HEAD' });
      if (!probe.ok) return null;
      const ct = probe.headers.get('content-type') || '';
      if (ct.includes('text/html')) return null;
    } catch {
      return null;
    }

    const loader = new GLTFLoader();
    try {
      await MeshoptDecoder.ready;
      loader.setMeshoptDecoder(MeshoptDecoder);
    } catch {
      // Cleaned float32 GLB loads cleanly without MeshoptDecoder
    }

    const gltf = await new Promise<GLTF | null>((resolve) => {
      loader.load(
        url,
        (loaded) => resolve(loaded),
        undefined,
        (err) => {
          console.warn('[RB22Loader] Failed to load models/rb22.glb:', err);
          resolve(null);
        }
      );
    });

    if (!gltf) return null;
        try {
      const template = buildRiggedTemplateFromGltf(gltf);
      cachedTemplate = template;
      return template;
    }
catch (err) {
      console.warn('[RB22Loader] Failed to rig rb22.glb:', err);
      return null;
    }
  })();

  return loadPromise;
}

export function getCachedRB22(): BuiltRB22Template | null {
  return cachedTemplate;
}

/**
 * Instantiates a lightweight clone of the single cached cleaned rb22.glb template
 * shared across Home/Garage showroom, Player car, Test Track, and all AI opponents.
 */
export function createRB22InstanceFromGltf(
  template: BuiltRB22Template,
  team: TeamInfo,
  castShadow: boolean,
  receiveShadow: boolean,
  options?: {
    isHero?: boolean;
    compound?: TireCompound;
    maxAnisotropy?: number;
  }
): RB22CarInstance {
  const root = new THREE.Group();
  const isHeroCar = Boolean(options?.isHero);
  const model = template.scene.clone(true);
  root.add(model);

  const secondaryColor = new THREE.Color(team.secondaryColor);
  const accentColor = new THREE.Color(team.accentColor);
  const useAuthenticRedBull = team.id === 'redbull' && !team.isCustomLivery;
  const isMatte = team.chassisStyle === 'matte';
  const isMetallic = team.chassisStyle === 'metallic';

  const clonedMaterials: THREE.Material[] = [];
  const rearLightMats: Array<THREE.MeshStandardMaterial | THREE.MeshLambertMaterial> = [];
  const clearLedMats: Array<THREE.MeshStandardMaterial | THREE.MeshLambertMaterial> = [];
  const brakeDiscMats: THREE.MeshStandardMaterial[] = [];
  const mirrorGlassMeshes: THREE.Mesh[] = [];
  const interiorObjects: THREE.Object3D[] = [];
  const matCache = new Map<THREE.Material, THREE.Material>();

  // Per-car Pirelli tire compound sidewall stripe material (zero normalMap, low envMapIntensity)
  const tireCompoundMat = new THREE.MeshStandardMaterial({
    color: COMPOUND_COLOR[options?.compound ?? 'soft'],
    roughness: 0.5,
    metalness: 0.05,
    envMapIntensity: 0.3,
  });
  clonedMaterials.push(tireCompoundMat);

  const getSharedPhysical = (orig: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    const cached = physicalBaseCache.get(orig);
    if (cached) return cached;

    const kind = classifyMaterial(orig.name || '');
    let built: THREE.MeshStandardMaterial;

    if (kind === 'paint' || kind === 'secondary' || kind === 'detail') {
      built = upgradeToPhysicalMaterial(orig, {
        roughness: isMatte ? 0.52 : 0.28,
        metalness: isMetallic ? 0.45 : 0.14,
      });
    } else if (kind === 'carbon') {
      built = upgradeToPhysicalMaterial(orig, {
        roughness: 0.46,
        metalness: 0.18,
      });
    } else if (kind === 'mirror') {
      built = upgradeToPhysicalMaterial(orig, {
        overrideColor: new THREE.Color(0xdde8f5),
        clearMap: true,
        roughness: 0.08,
        metalness: 0.9,
      });
    } else if (kind === 'glass') {
      built = upgradeToPhysicalMaterial(orig, {
        roughness: 0.14,
        metalness: 0.1,
      });
    } else if (kind === 'tire') {
      built = upgradeToPhysicalMaterial(orig, {
        roughness: Math.max(orig.roughness, 0.84),
        metalness: 0.0,
      });
    } else if (kind === 'metal' || kind === 'wheel_hub') {
      built = upgradeToPhysicalMaterial(orig, {
        roughness: 0.34,
        metalness: 0.55,
      });
    } else {
      built = upgradeToPhysicalMaterial(orig);
    }

    physicalBaseCache.set(orig, built);
    return built;
  };

  model.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;

    // Kill real-time shadows unconditionally on ALL meshes (player & AI)
    mesh.castShadow = false;
    mesh.receiveShadow = false;

    // Bind live tire compound ring material
    if (mesh.userData.isCompoundRing) {
      mesh.material = tireCompoundMat;
      return;
    }

    const firstMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const firstMatName = (firstMat?.name || '').toLowerCase();
    const rawKind = (mesh.userData.rb22MatKind as MaterialKind | undefined) ??
      classifyMaterial(firstMat?.name || '');
    const isRearLightMesh = rawKind === 'rear_light' || firstMatName.includes('rear_light');
    const kind: MaterialKind = isRearLightMesh ? 'rear_light' : rawKind;

    // Hide Red Bull sponsor decals and #3 number on rival teams & custom liveries
    if (!useAuthenticRedBull && (kind === 'decals' || kind === 'number')) {
      mesh.visible = false;
      return;
    }

    if (isHeroCar && isHeroInteriorMesh(mesh.name, kind)) {
      interiorObjects.push(mesh);
    }

    if (kind === 'mirror' && isHeroCar) {
      mirrorGlassMeshes.push(mesh);
    }

    const handleMat = (orig: THREE.Material): THREE.Material => {
      if (matCache.has(orig)) return matCache.get(orig)!;
      if (!(orig instanceof THREE.MeshStandardMaterial)) return orig;

      const origNameLower = (orig.name || '').toLowerCase();
      const matIsRearLight = isRearLightMesh || origNameLower.includes('rear_light');

      // Ultra-fast MeshLambertMaterial path for ALL AI cars
      if (!isHeroCar) {
        if (matIsRearLight) {
          const cloned = makeAISimpleMaterial(orig, new THREE.Color(0xcc1111), true);
          cloned.emissive = new THREE.Color(0x880000);
          cloned.emissiveIntensity = 0.65;
          clonedMaterials.push(cloned);
          rearLightMats.push(cloned);
          matCache.set(orig, cloned);
          return cloned;
        }
        if (useAuthenticRedBull) {
          let cached = aiSimpleBaseCache.get(orig);
          if (!cached) {
            cached = makeAISimpleMaterial(orig);
            aiSimpleBaseCache.set(orig, cached);
          }
          matCache.set(orig, cached);
          return cached;
        }
        if (kind === 'paint' || kind === 'secondary' || kind === 'detail') {
          const liveryTex = kind === 'paint' ? getTeamRB22LiveryTexture(team) : null;
          const color =
            kind === 'paint'
              ? new THREE.Color(0xffffff)
              : kind === 'secondary'
                ? secondaryColor
                : accentColor;
          const key = `${team.id}:${kind}:${color.getHexString()}`;
          let cached = aiTeamColorCache.get(key);
          if (!cached) {
            cached = makeAISimpleMaterial(orig, color, true, liveryTex);
            aiTeamColorCache.set(key, cached);
          }
          matCache.set(orig, cached);
          return cached;
        }
        let cached = aiSimpleBaseCache.get(orig);
        if (!cached) {
          cached = makeAISimpleMaterial(orig);
          aiSimpleBaseCache.set(orig, cached);
        }
        matCache.set(orig, cached);
        return cached;
      }

      // Per-car rear rain / brake light (Hero)
      if (matIsRearLight) {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: new THREE.Color(0xcc1111),
          clearMap: true,
          roughness: 0.25,
          metalness: 0.0,
        });
        cloned.emissive = new THREE.Color(0x880000);
        cloned.emissiveIntensity = 0.65;
        clonedMaterials.push(cloned);
        rearLightMats.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      // Hero steering wheel shift LED strip (clearled.003) synced to live RPM
      if (origNameLower.includes('clearled')) {
        const cloned = new THREE.MeshLambertMaterial({
          name: orig.name,
          color: new THREE.Color(0x1f2937),
          emissive: new THREE.Color(0x000000),
          emissiveIntensity: 0,
          side: orig.side,
        });
        clonedMaterials.push(cloned);
        clearLedMats.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      // Brake discs kept clean without heavy emissive glow spikes (Hero)
      if (kind === 'disc') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          roughness: 0.6,
          metalness: 0.4,
        });
        clonedMaterials.push(cloned);
        brakeDiscMats.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      // Authentic Oracle Red Bull Racing preserves original livery textures (stripped shaders)
      if (useAuthenticRedBull) {
        const sharedPhys = getSharedPhysical(orig);
        matCache.set(orig, sharedPhys);
        return sharedPhys;
      }

      // Rival team or Player Custom Livery (multi-tone textured livery + crisp secondary & accent trim)
      if (kind === 'paint') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: new THREE.Color(0xffffff),
          overrideMap: getTeamRB22LiveryTexture(team),
          roughness: isMatte ? 0.50 : isMetallic ? 0.24 : 0.22,
          metalness: isMetallic ? 0.58 : isMatte ? 0.14 : 0.20,
        });
        clonedMaterials.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      if (kind === 'secondary') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: secondaryColor,
          clearMap: true,
          roughness: isMatte ? 0.46 : 0.24,
          metalness: isMetallic ? 0.50 : 0.20,
        });
        clonedMaterials.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      if (kind === 'detail') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: accentColor,
          clearMap: true,
          roughness: isMatte ? 0.42 : 0.24,
          metalness: isMetallic ? 0.46 : 0.22,
        });
        clonedMaterials.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      const sharedPhys = getSharedPhysical(orig);
      matCache.set(orig, sharedPhys);
      return sharedPhys;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(handleMat);
    } else if (mesh.material) {
      mesh.material = handleMat(mesh.material);
    }
  });

  const find = (name: string): THREE.Object3D | null => model.getObjectByName(name) ?? null;
  const steeringWheel = find('steering_wheel');
  if (isHeroCar && steeringWheel) {
    interiorObjects.push(steeringWheel);
  }

  // Attach live digital cockpit LCD screen flush over the real RB22 wheel LCD face
  let steeringScreen: SteeringWheelScreen | null = null;
  let lcdGeo: THREE.PlaneGeometry | null = null;
  let lcdMat: THREE.MeshBasicMaterial | null = null;

  if (options?.isHero && steeringWheel && template.lcdLocalPos) {
    steeringScreen = new SteeringWheelScreen(options.maxAnisotropy ?? 4);
    lcdGeo = new THREE.PlaneGeometry(template.lcdSize.x, template.lcdSize.y);
    lcdMat = new THREE.MeshBasicMaterial({
      map: steeringScreen.texture,
      toneMapped: false,
    });
    const lcdMesh = new THREE.Mesh(lcdGeo, lcdMat);
    lcdMesh.name = 'rb22_live_lcd';
    lcdMesh.position.copy(template.lcdLocalPos);
    lcdMesh.quaternion.copy(template.lcdQuat);
    steeringWheel.add(lcdMesh);
    interiorObjects.push(lcdMesh);
    clonedMaterials.push(lcdMat);
  }

  const drsPivotObj = find('DRS_Flap_Pivot');
  return {
    root,
    steerFL: find('steer_fl'),
    steerFR: find('steer_fr'),
    wheelFL: find('wheel_fl'),
    wheelFR: find('wheel_fr'),
    wheelRL: find('wheel_rl'),
    wheelRR: find('wheel_rr'),
    steeringWheel,
    steeringScreen,
    rearWingFlap: find('rear_wing_flap'),
    drsPivot: drsPivotObj instanceof THREE.Group ? drsPivotObj : null,
    frontWingL: find('front_wing_l'),
    frontWingR: find('front_wing_r'),
    rearEndplateL: find('rear_endplate_l'),
    rearEndplateR: find('rear_endplate_r'),
    mirrorL: find('mirror_l'),
    mirrorR: find('mirror_r'),
    mirrorGlassMeshes,
    brakeDiscMats,
    rearLightMats,
    clearLedMats,
    interiorObjects,
    tireCompoundMat,
    wheelCenters: template.wheelCenters,
    frontWheelRadius: template.frontWheelRadius,
    rearWheelRadius: template.rearWheelRadius,
    clonedMaterials,
    dispose: () => {
      steeringScreen?.dispose();
      lcdGeo?.dispose();
      for (const m of clonedMaterials) m.dispose();
    },
  };
}

export async function instantiateRB22Rig(
  team: TeamInfo,
  castShadow: boolean,
  receiveShadow: boolean,
  options?: {
    isHero?: boolean;
    compound?: TireCompound;
    maxAnisotropy?: number;
  }
): Promise<RB22CarInstance | null> {
  const template = cachedTemplate ?? (await preloadRB22Model());
  if (!template) return null;
  return createRB22InstanceFromGltf(template, team, castShadow, receiveShadow, options);
}
