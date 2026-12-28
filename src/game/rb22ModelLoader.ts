import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { TeamInfo } from './types';

export interface RB22CarInstance {
  root: THREE.Group;
  steerFL: THREE.Object3D | null;
  steerFR: THREE.Object3D | null;
  wheelFL: THREE.Object3D | null;
  wheelFR: THREE.Object3D | null;
  wheelRL: THREE.Object3D | null;
  wheelRR: THREE.Object3D | null;
  steeringWheel: THREE.Object3D | null;
  rearWingFlap: THREE.Object3D | null;
  frontWingL: THREE.Object3D | null;
  frontWingR: THREE.Object3D | null;
  rearEndplateL: THREE.Object3D | null;
  rearEndplateR: THREE.Object3D | null;
  mirrorL: THREE.Object3D | null;
  mirrorR: THREE.Object3D | null;
  rearLightMats: THREE.MeshPhysicalMaterial[];
  clonedMaterials: THREE.Material[];
}

const RB22_URL = './models/f1_2026_rb22.glb';

let cachedGltf: GLTF | null = null;
let loadPromise: Promise<GLTF | null> | null = null;
// Cache upgraded physical base materials per original GLTF material so Red Bull cars share them
const physicalBaseCache = new WeakMap<THREE.Material, THREE.MeshPhysicalMaterial>();

/**
 * Upgrades a standard glTF material into a clearcoat MeshPhysicalMaterial while
 * preserving every embedded texture map (albedo, normal, ORM roughness/metalness, AO, emissive).
 */
function upgradeToPhysicalMaterial(
  orig: THREE.MeshStandardMaterial,
  opts?: {
    overrideColor?: THREE.Color;
    clearMap?: boolean;
    roughness?: number;
    metalness?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    envMapIntensity?: number;
    ior?: number;
  }
): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    name: orig.name,
    color: opts?.overrideColor ? opts.overrideColor.clone() : orig.color.clone(),
    map: opts?.clearMap ? null : orig.map,
    normalMap: orig.normalMap,
    normalScale: orig.normalScale.clone(),
    roughnessMap: orig.roughnessMap,
    roughness: opts?.roughness ?? orig.roughness,
    metalnessMap: orig.metalnessMap,
    metalness: opts?.metalness ?? orig.metalness,
    aoMap: orig.aoMap,
    aoMapIntensity: orig.aoMapIntensity,
    emissive: orig.emissive.clone(),
    emissiveMap: orig.emissiveMap,
    emissiveIntensity: orig.emissiveIntensity,
    alphaMap: orig.alphaMap,
    alphaTest: orig.alphaTest,
    transparent: orig.transparent,
    opacity: orig.opacity,
    side: orig.side,
    vertexColors: orig.vertexColors,
    clearcoat: opts?.clearcoat ?? 0,
    clearcoatRoughness: opts?.clearcoatRoughness ?? 0.1,
    ior: opts?.ior ?? 1.5,
    reflectivity: 0.9,
    envMapIntensity: opts?.envMapIntensity ?? 1.35,
  });
  if (orig.map) {
    m.map!.colorSpace = THREE.SRGBColorSpace;
  }
  if (orig.emissiveMap) {
    m.emissiveMap!.colorSpace = THREE.SRGBColorSpace;
  }
  return m;
}

function classifyMaterial(name: string): {
  kind: 'rear_light' | 'paint' | 'secondary' | 'detail' | 'carbon' | 'tire' | 'glass' | 'metal' | 'other';
} {
  const n = name.toLowerCase();
  if (n.includes('rear_light')) return { kind: 'rear_light' };
  if (n.includes('tyre') || n.includes('tire') || n.includes('rubber') || n.includes('sidewall') || n.includes('tread')) {
    return { kind: 'tire' };
  }
  if (n.includes('glass') || n.includes('visor') || n.includes('mirror')) return { kind: 'glass' };
  if (n.includes('carbon')) return { kind: 'carbon' };
  if (n.includes('paint')) return { kind: 'paint' };
  if (n.includes('redbull_color')) return { kind: 'secondary' };
  if (n.includes('detail')) return { kind: 'detail' };
  if (n.includes('metal') || n.includes('rim') || n.includes('brake') || n.includes('disc') || n.includes('exhaust') || n.includes('chrome') || n.includes('titanium') || n.includes('wheel')) {
    return { kind: 'metal' };
  }
  return { kind: 'other' };
}

/**
 * Loads the rigged 16-node 2026 Red Bull RB22 GLB model once and caches it
 * in memory so all cars on the grid share GPU geometry buffers and textures.
 */
export function preloadRB22Model(): Promise<GLTF | null> {
  if (cachedGltf) return Promise.resolve(cachedGltf);
  if (loadPromise) return loadPromise;

  loadPromise = (async (): Promise<GLTF | null> => {
    try {
      const probe = await fetch(RB22_URL, { method: 'HEAD' });
      if (!probe.ok) return null;
      const ct = probe.headers.get('content-type') || '';
      if (ct.includes('text/html')) return null;
    } catch {
      return null;
    }
    const loader = new GLTFLoader();
    return new Promise<GLTF | null>((resolve) => {
      loader.load(
        RB22_URL,
        (gltf) => {
          cachedGltf = gltf;
          resolve(gltf);
        },
        undefined,
        () => resolve(null)
      );
    });
  })();
  return loadPromise;
}

export function getCachedRB22(): GLTF | null {
  return cachedGltf;
}

/**
 * Creates a lightweight cloned instance of the rigged RB22 GLB with MeshPhysicalMaterial
 * clearcoat car paint, realistic carbon/rubber/visor differentiation, team livery tinting,
 * and individually addressable wheel/steering/DRS/wing nodes.
 */
export function createRB22InstanceFromGltf(
  gltf: GLTF,
  team: TeamInfo,
  castShadow: boolean,
  receiveShadow: boolean
): RB22CarInstance {
  const root = new THREE.Group();
  const model = gltf.scene.clone(true);
  root.add(model);

  const primaryColor = new THREE.Color(team.primaryColor);
  const secondaryColor = new THREE.Color(team.secondaryColor);
  const accentColor = new THREE.Color(team.accentColor);
  const isRedBull = team.id === 'redbull';
  const isMatte = team.chassisStyle === 'matte';
  const isMetallic = team.chassisStyle === 'metallic';

  const clonedMaterials: THREE.Material[] = [];
  const rearLightMats: THREE.MeshPhysicalMaterial[] = [];
  const matCache = new Map<THREE.Material, THREE.Material>();

  const getSharedPhysical = (orig: THREE.MeshStandardMaterial): THREE.MeshPhysicalMaterial => {
    const cached = physicalBaseCache.get(orig);
    if (cached) return cached;

    const { kind } = classifyMaterial(orig.name || '');
    let built: THREE.MeshPhysicalMaterial;

    if (kind === 'paint' || kind === 'secondary' || kind === 'detail') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.65,
        ior: 1.54,
      });
    } else if (kind === 'carbon') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 0.55,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.28,
        ior: 1.5,
      });
    } else if (kind === 'glass') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        roughness: Math.min(orig.roughness, 0.08),
        envMapIntensity: 1.95,
        ior: 1.56,
      });
    } else if (kind === 'tire') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 0.0,
        roughness: Math.max(orig.roughness, 0.78),
        metalness: 0.0,
        envMapIntensity: 0.65,
      });
    } else if (kind === 'metal') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 0.25,
        clearcoatRoughness: 0.2,
        envMapIntensity: 1.55,
      });
    } else {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 0.65,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.4,
      });
    }

    physicalBaseCache.set(orig, built);
    return built;
  };

  model.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;

    const handleMat = (orig: THREE.Material): THREE.Material => {
      if (matCache.has(orig)) return matCache.get(orig)!;
      if (!(orig instanceof THREE.MeshStandardMaterial)) return orig;

      const { kind } = classifyMaterial(orig.name || '');

      // Track rear rain/ERS light material per car for live braking & strobe bloom
      if (kind === 'rear_light') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          roughness: 0.12,
          envMapIntensity: 1.4,
        });
        cloned.emissive = new THREE.Color(0x000000);
        cloned.emissiveIntensity = 0;
        cloned.toneMapped = false; // Allow HDR glow straight into UnrealBloomPass
        clonedMaterials.push(cloned);
        rearLightMats.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      // Preserve authentic RB22 textures with physical clearcoat for Oracle Red Bull Racing
      if (isRedBull) {
        const sharedPhys = getSharedPhysical(orig);
        matCache.set(orig, sharedPhys);
        return sharedPhys;
      }

      // Tinted MeshPhysicalMaterial clearcoat car paint for rival teams
      if (kind === 'paint') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: primaryColor,
          clearMap: true,
          roughness: isMatte ? 0.50 : isMetallic ? 0.28 : 0.18,
          metalness: isMetallic ? 0.74 : 0.18,
          clearcoat: isMatte ? 0.28 : 1.0,
          clearcoatRoughness: isMatte ? 0.34 : 0.09,
          envMapIntensity: isMetallic ? 1.88 : isMatte ? 1.15 : 1.68,
          ior: 1.54,
        });
        clonedMaterials.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      if (kind === 'secondary') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: secondaryColor,
          clearMap: true,
          roughness: isMatte ? 0.48 : 0.22,
          metalness: isMetallic ? 0.55 : 0.18,
          clearcoat: isMatte ? 0.32 : 1.0,
          clearcoatRoughness: isMatte ? 0.30 : 0.10,
          envMapIntensity: 1.55,
          ior: 1.52,
        });
        clonedMaterials.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      if (kind === 'detail') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: primaryColor.clone().lerp(accentColor, 0.35),
          clearcoat: 1.0,
          clearcoatRoughness: 0.10,
          envMapIntensity: 1.58,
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

  return {
    root,
    steerFL: find('steer_fl'),
    steerFR: find('steer_fr'),
    wheelFL: find('wheel_fl'),
    wheelFR: find('wheel_fr'),
    wheelRL: find('wheel_rl'),
    wheelRR: find('wheel_rr'),
    steeringWheel: find('steering_wheel'),
    rearWingFlap: find('rear_wing_flap'),
    frontWingL: find('front_wing_l'),
    frontWingR: find('front_wing_r'),
    rearEndplateL: find('rear_endplate_l'),
    rearEndplateR: find('rear_endplate_r'),
    mirrorL: find('mirror_l'),
    mirrorR: find('mirror_r'),
    rearLightMats,
    clonedMaterials,
  };
}

export async function instantiateRB22Rig(
  team: TeamInfo,
  castShadow: boolean,
  receiveShadow: boolean
): Promise<RB22CarInstance | null> {
  const gltf = cachedGltf ?? (await preloadRB22Model());
  if (!gltf) return null;
  return createRB22InstanceFromGltf(gltf, team, castShadow, receiveShadow);
}
