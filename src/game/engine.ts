import * as THREE from 'three';
import { F1AudioEngine } from './audio';
import {
  buildF1Car,
  createSharedCarAssets,
  disposeSharedCarAssets,
  F1CarRig,
  SharedCarAssets,
} from './carBuilder';
import type {
  StandingsWorkerRequest,
  StandingsWorkerResponse,
  WorkerCarInput,
} from './telemetryWorker';
import {
  buildCircuitEnvironment,
  createReflectionEnvironmentScene,
  EnvironmentRig,
} from './environmentBuilder';
import { PostProcessingPipeline } from './postProcessing';
import { preloadRB22Model } from './rb22ModelLoader';
import {
  CAMPAIGN_GRID_CARS,
  F1_TEAMS,
  MULTIPLAYER_GRID_CARS,
  QUICK_RACE_MAX_CARS,
  QUICK_RACE_MIN_CARS,
  RACE_GRID_TEAMS,
  resolveTeamInfo,
} from './teams';
import {
  CarState,
  CollisionIncident,
  evaluateAerodynamics,
  getGearForSpeedMs,
  getRpmForSpeedAndGear,
  IDLE_RPM,
  isInsideDrsDetection,
  MAX_RPM,
  PlayerInputState,
  resolveCarCollisions,
  stepCarPhysics,
  updateAIControls,
  updateProgressiveControls,
} from './physics';
import type { AnalyticalSurfaceHit } from './tracks';
import { getMinPhysicalLapSec, packSanitizedInput, PHYSICS_SPEC } from './antiCheat';
import { LODManager } from './lodManager';
import { TypedParticleRing } from './objectPool';
import type { GhostCarSystem } from './ghostSystem';
import type { LabDamageSystem } from './labDamage';
import type {
  PhysicsWorkerCarInit,
  PhysicsWorkerCommand,
  PhysicsWorkerEvent,
} from './physicsWorker';
import {
  attachSharedTelemetryViews,
  CAR_SLOT,
  createSharedTelemetryBuffer,
  decodeSurface,
  decodeTire,
  FLAG_BIT,
  FLOATS_PER_CAR,
  HDR_F32,
  readSharedSeq,
  type SharedTelemetryViews,
} from './sharedBuffer';
import { saveBestLap } from './storage';
import {
  createCarbonTextures,
  createContactShadowTexture,
  createTireSidewallTexture,
  createTireTreadTexture,
} from './textures';
import {
  forwardWrapDist,
  getTrackById,
  TrackData,
  TrackSample,
} from './tracks';
import {
  AppChunk,
  CameraMode,
  ControlSettings,
  DEFAULT_KEYBINDINGS_P2,
  DetailLevel,
  FastTelemetry,
  FlagState,
  GamePhase,
  GraphicsOptionLevel,
  LapRecord,
  NoticeMessage,
  RaceConfig,
  StandingEntry,
  TelemetrySnapshot,
  TIRE_SPECS,
  TireCompound,
  VISUAL_PRESET_DEFAULTS,
  WeatherPreset,
} from './types';
import {
  createSoftParticleTexture,
  resolveWeatherAtmosphere,
  WeatherAtmosphere,
} from './weather';
import { SparkStreakPool } from './sparkStreaks';
import { WetSpraySystem } from './wetSpray';
import {
  createWeatherState,
  setWeatherTarget,
  stepWeatherState,
  type WeatherState,
} from './weatherMachine';

const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _shadowLightDir = new THREE.Vector3();
const _shadowRight = new THREE.Vector3();
const _shadowUp = new THREE.Vector3();
const _shadowTargetPos = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _scratchColor = new THREE.Color();
const _sampleTmp: TrackSample = {
  x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, nx: 1, ny: 0, nz: 0,
  curvature: 0, bank: 0, width: 14, s: 0, dist: 0,
};

export interface LoadingState {
  active: boolean;
  progress: number;
  label: string;
}

const isSoftwareGl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

const isIntegratedGpu = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /Intel.*(HD|UHD|Iris)|HD Graphics|Broadwell|Skylake|Haswell|Mali|Adreno/i.test(gpu);
  } catch {
    return false;
  }
})();

interface ParticlePool {
  points: THREE.Points;
  ring: TypedParticleRing;
}

interface AmbientParticlePool {
  points: THREE.Points;
  pos: Float32Array;
  phase: Float32Array;
  speed: Float32Array;
  count: number;
  material: THREE.PointsMaterial;
}

interface RenderPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class ApexGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private cameraP2: THREE.PerspectiveCamera;
  private rearCamera: THREE.PerspectiveCamera;
  private rearCameraP2: THREE.PerspectiveCamera;
  private dirLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private pmremGenerator: THREE.PMREMGenerator;
  private pmremTarget: THREE.WebGLRenderTarget | null = null;
  private postProcessing: PostProcessingPipeline | null = null;
  private sharedAssets: SharedCarAssets;
  private audio = new F1AudioEngine();

  private trackData: TrackData;
  private envRig: EnvironmentRig | null = null;
  private carStates: CarState[] = [];
  private prevCarPoses: RenderPose[] = [];
  private renderCarPoses: RenderPose[] = [];
  private carRigs: F1CarRig[] = [];
  private carGroup = new THREE.Group();
  private particles: ParticlePool;
  private sparkStreaks: SparkStreakPool;
  private wetSpray: WetSpraySystem;
  private ambientParticles: AmbientParticlePool;
  private particleTexSoft: THREE.CanvasTexture;
  private atmosphere: WeatherAtmosphere;

  private phase: GamePhase = 'opening';
  private activeChunk: AppChunk = 'HOME';
  private showroomGroup: THREE.Group | null = null;
  private showroomTurntableGroup: THREE.Group | null = null;
  private showroomSpinTimer = 0;
  private readonly showroomSpinDuration = 6.2;
  private showroomDisposables: Array<{ dispose: () => void }> = [];
  private garageOrbitYaw = 0.62;
  private garageOrbitDist = 7.4;
  private garageDragging = false;
  private garageLastX = 0;
  private lastResultsSnapshot: TelemetrySnapshot | null = null;
  private cameraMode: CameraMode;
  private cameraModeP2: CameraMode;
  private settings: ControlSettings;
  private raceConfig: RaceConfig;
  private onTelemetry: (snap: TelemetrySnapshot) => void;
  private onFastTelemetry?: (t: FastTelemetry) => void;
  private readonly fastTelemetryBuf: FastTelemetry = {
    speedKmh: 0,
    gear: 1,
    rpmRatio: 0,
    throttle: 0,
    brake: 0,
    ersCharge: 1,
    drsActive: false,
  };

  private input: PlayerInputState = {
    throttleHeld: false,
    brakeHeld: false,
    reverseHeld: false,
    leftHeld: false,
    rightHeld: false,
    drsHeld: false,
    ersHeld: false,
    lookBackHeld: false,
    mouseSteer: null,
  };

  private inputP2: PlayerInputState = {
    throttleHeld: false,
    brakeHeld: false,
    reverseHeld: false,
    leftHeld: false,
    rightHeld: false,
    drsHeld: false,
    ersHeld: false,
    lookBackHeld: false,
    mouseSteer: null,
  };

  private frameId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private elapsedOpening = 0;
  private showroomAngle = 0.65;
  private raceElapsed = 0;
  private countdownTimer = 0;
  private countdownLights = 0;
  private countdownHoldDuration = 1.6;
  private lastEmitTime = 0;
  private lastGear = 1;
  private lastGearP2 = 1;
  private notice: NoticeMessage | null = null;
  private noticeSeq = 1;
  private prevTrackWarnings = 0;
  private prevPenaltySec = 0;
  private prevPitStops = 0;
  private prevBrakesFailed = false;
  private prevJumpStart = false;
  private prevTrackWarningsP2 = 0;
  private prevPenaltySecP2 = 0;
  private prevPitStopsP2 = 0;
  private prevJumpStartP2 = false;
  private lightsOutAtMs: number | null = null;
  private startReactionMs: number | null = null;
  private startReactionLabel: string | null = null;
  private redFlagTimer = 0;
  private redFlagReason: string | null = null;
  private blackFlagTimer = 0;
  private blackFlagBanner: TelemetrySnapshot['blackFlagBanner'] = null;
  private collisionIncidents: CollisionIncident[] = [];
  private disposed = false;
  private isListeningForKey = false;
  private modalOpen = false;
  private sideMirrorRT: THREE.WebGLRenderTarget | null = null;
  private rearMirrorP2RT: THREE.WebGLRenderTarget | null = null;
  private mirrorBlitScene: THREE.Scene | null = null;
  private mirrorBlitCam: THREE.OrthographicCamera | null = null;
  private mirrorBlitMat: THREE.ShaderMaterial | null = null;
  private mirrorBlitGeo: THREE.PlaneGeometry | null = null;
  private sideMirrorBoundRigIdx = -1;
  private drsEnabledByRace = true;
  private engineReady = false;
  private standingsWorker: Worker | null = null;
  private workerSeq = 0;
  private workerBusy = false;
  private latestWorkerResult: StandingsWorkerResponse | null = null;
  private adaptiveDpr = 1.0;
  private adaptiveTimer = 0;
  private visualFrameTick = 0;
  private mirrorFrameTick = 0;
  private shadowFrameTick = 0;
  private didInitialMirrorRender = false;
  private releaseTimers: Record<string, number> = {};
  private weatherState: WeatherState = createWeatherState('golden');
  private carLod = new LODManager();
  private sharedViews: SharedTelemetryViews | null = null;
  private physicsWorker: Worker | null = null;
  private physicsWorkerReady = false;
  private physicsWorkerBusy = false;
  private lastSharedSeq = -1;
  private returnFallbackBuffer: ArrayBuffer | undefined = undefined;
  private workerLastMeta: PhysicsWorkerEvent['carMeta'] = undefined;
  private ghostSystem: GhostCarSystem | null = null;
  private labDamage: LabDamageSystem | null = null;
  private lapHistory: LapRecord[] = [];
  private trackEvolutionTick = 0;
  private lastGhostDeltaMs: number | null = null;
  private bestSectorSplitsMs: [number | null, number | null, number | null] = [null, null, null];
  private lastSectorSplitsMs: [number | null, number | null, number | null] = [null, null, null];
  private onLoadingChange?: (state: LoadingState) => void;
  private isLoading = false;
  private lastGhostActive: boolean | null = null;
  private initSettings: ControlSettings;
  private initWeather: WeatherPreset;

  private camPos = new THREE.Vector3(0, 6, -30);
  private camLook = new THREE.Vector3(0, 1, 0);
  private camYaw = 0;
  private camRoll = 0;
  private impactShake = 0;
  private headSurge = 0;
  private wallScrapeLevel = 0;
  private brakeLockActive = false;
  private boostPadActive = false;
  // Preallocated zero-GC instances for conditional swept ground raycast fallback
  private readonly groundRaycaster = new THREE.Raycaster();
  private readonly groundRayOrigin = new THREE.Vector3();
  private readonly groundRayDir = new THREE.Vector3(0, -1, 0);
  private readonly groundRayHits: THREE.Intersection[] = [];
  private readonly groundSurfScratch: AnalyticalSurfaceHit = {
    y: 0,
    splineY: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    s: 0,
    ribbonLat: 0,
    bank: 0,
    nearEdge: false,
    offTrack: false,
    onRampOrCrest: false,
  };
  private readonly wheelRayLocalX = new Float32Array([0.92, -0.92, 0.92, -0.92, 0.0, 0.0]);
  private readonly wheelRayLocalZ = new Float32Array([1.72, 1.72, -1.72, -1.72, 2.85, -2.45]);

  private camYawP2 = 0;
  private camRollP2 = 0;
  private impactShakeP2 = 0;
  private headSurgeP2 = 0;

  // Reusable camera state scratch objects (zero per-frame allocations)
  private readonly camState1 = { yaw: 0, roll: 0, impactShake: 0, headSurge: 0 };
  private readonly camState2 = { yaw: 0, roll: 0, impactShake: 0, headSurge: 0 };

  // Smooth opening camera sweep/drop-in on race start
  private openingSweepTimer = 0;
  private readonly openingSweepDuration = 1.35;
  private readonly sweepStartPos = new THREE.Vector3();
  private readonly sweepStartLook = new THREE.Vector3();
  private readonly sweepTargetPos = new THREE.Vector3();

  // Training Ground free-roam showroom inspection camera state
  private freeCamActive = false;
  private freeCamPos = new THREE.Vector3();
  private freeCamYaw = 0;
  private freeCamPitch = -0.18;
  private freeCamSpeed = 4.2;
  private freeCamDragging = false;
  private freeCamLastX = 0;
  private freeCamLastY = 0;
  private freeCamKeys = {
    fwd: false,
    back: false,
    left: false,
    right: false,
    up: false,
    down: false,
    fast: false,
  };
  private freeCamForward = new THREE.Vector3();
  private freeCamRight = new THREE.Vector3();
  private readonly freeCamIdleInput: PlayerInputState = {
    throttleHeld: false,
    brakeHeld: true,
    reverseHeld: false,
    leftHeld: false,
    rightHeld: false,
    drsHeld: false,
    ersHeld: false,
    lookBackHeld: false,
    mouseSteer: null,
  };

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: () => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundResize: () => void;
  private boundBlur: () => void;
  private boundVisibility: () => void;

  constructor(
    container: HTMLElement,
    initialSettings: ControlSettings,
    initialConfig: RaceConfig,
    onTelemetry: (snap: TelemetrySnapshot) => void,
    onLoadingChange?: (state: LoadingState) => void,
    onFastTelemetry?: (t: FastTelemetry) => void
  ) {
    this.container = container;
    this.settings = initialSettings;
    this.initSettings = initialSettings;
    this.initWeather = initialConfig.weather ?? 'golden';
    this.raceConfig = initialConfig;
    this.cameraMode = initialSettings.defaultCamera;
    this.cameraModeP2 = initialSettings.defaultCamera;
    this.onTelemetry = onTelemetry;
    this.onLoadingChange = onLoadingChange;
    this.onFastTelemetry = onFastTelemetry;

    const initShadows = this.getEffectiveShadows(initialSettings);
    const initDetail = this.getEffectiveDetail(initialSettings);
    const initPostFx = Boolean(initialSettings.postFx);

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.adaptiveDpr = 1;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    // Kill expensive real-time shadow maps unconditionally (blob-shadow quads used under every car)
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = false;
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.scene = new THREE.Scene();
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);

    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(initialSettings.fovBase, aspect, 0.14, 6200);
    this.cameraP2 = new THREE.PerspectiveCamera(initialSettings.fovBase, aspect, 0.14, 6200);
    this.rearCamera = new THREE.PerspectiveCamera(62, 4.0, 0.25, 155);
    this.rearCameraP2 = new THREE.PerspectiveCamera(62, 3.6, 0.25, 155);

    this.hemiLight = new THREE.HemisphereLight(0xb2d8fa, 0x3f4a37, 0.92);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff4dd, 3.85);
    this.dirLight.position.set(140, 180, 90);
    this.dirLight.castShadow = false;
    const shadowRes = !isSoftwareGl && initShadows === 'high' ? 1024 : 512;
    this.dirLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.dirLight.shadow.camera.near = 12;
    this.dirLight.shadow.camera.far = 280;
    const d = initShadows === 'high' ? 24 : 20;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.00025;
    this.dirLight.shadow.normalBias = 0.03;
    this.dirLight.shadow.radius = 1.6;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Keep opposing rim light detached from scene so Three.js compiles NUM_DIR_LIGHTS=1 (2x faster direct light shaders)
    this.rimLight = new THREE.DirectionalLight(0x9bc4f0, 0);
    this.rimLight.position.set(0, 100, 0);
    this.rimLight.castShadow = false;
    this.rimLight.visible = false;

    const hwAniso = this.renderer.capabilities.getMaxAnisotropy();
    const maxAniso =
      initDetail === 'low'
        ? 1
        : initDetail === 'medium'
        ? Math.min(2, hwAniso)
        : Math.min(4, hwAniso);
    const carbonTex = createCarbonTextures(maxAniso);
    const shadowTex = createContactShadowTexture();
    const tireTreadTex = createTireTreadTexture(maxAniso);
    const tireTex = {
      soft: createTireSidewallTexture('soft', maxAniso),
      medium: createTireSidewallTexture('medium', maxAniso),
      hard: createTireSidewallTexture('hard', maxAniso),
      inter: createTireSidewallTexture('inter', maxAniso),
      wet: createTireSidewallTexture('wet', maxAniso),
    };
    this.sharedAssets = createSharedCarAssets(
      carbonTex.map,
      shadowTex,
      tireTreadTex,
      tireTex,
      maxAniso,
      carbonTex.bumpMap,
      undefined,
      carbonTex.normalMap,
      carbonTex.roughnessMap
    );
    if (!isSoftwareGl) {
      const initW = this.container.clientWidth || window.innerWidth;
      const initH = Math.max(1, this.container.clientHeight || window.innerHeight);
      const mW = Math.min(isIntegratedGpu ? 320 : 448, Math.max(192, Math.floor(initW * 0.5)));
      const mH = Math.min(isIntegratedGpu ? 96 : 128, Math.max(64, Math.floor(initH * 0.25)));
      this.sideMirrorRT = new THREE.WebGLRenderTarget(mW, mH, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
      });
      this.mirrorBlitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.mirrorBlitGeo = new THREE.PlaneGeometry(2, 2);
      this.mirrorBlitMat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tMirror: { value: this.sideMirrorRT.texture },
          uTexel: { value: new THREE.Vector2(1 / mW, 1 / mH) },
          uExposure: { value: this.renderer.toneMappingExposure },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tMirror;
          uniform vec2 uTexel;
          uniform float uExposure;
          varying vec2 vUv;

          // Lightweight ACES Filmic curve so linear RT output matches main camera without golden blowouts
          vec3 acesToneMap(vec3 x) {
            const float a = 2.51;
            const float b = 0.03;
            const float c = 2.43;
            const float d = 0.59;
            const float e = 0.14;
            return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
          }

          void main() {
            // Horizontal flip yields true mirror reflection without breaking backface culling
            vec2 uv = vec2(1.0 - vUv.x, vUv.y);
            vec3 c = max(texture2D(tMirror, uv).rgb, vec3(0.0));
            // Gentle 5-tap sharpening for clean approaching car readability without halo artifacts
            vec3 blur = (
              max(texture2D(tMirror, uv + vec2(uTexel.x, 0.0)).rgb, vec3(0.0)) +
              max(texture2D(tMirror, uv - vec2(uTexel.x, 0.0)).rgb, vec3(0.0)) +
              max(texture2D(tMirror, uv + vec2(0.0, uTexel.y)).rgb, vec3(0.0)) +
              max(texture2D(tMirror, uv - vec2(0.0, uTexel.y)).rgb, vec3(0.0))
            ) * 0.25;
            vec3 sharp = max(c + (c - blur) * 0.26, vec3(0.0));
            // Apply exposure, ACES Filmic tone mapping, and linear-to-sRGB conversion
            vec3 mapped = acesToneMap(sharp * uExposure * 0.92);
            vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
            // Subtle dark-glass edge vignette for clean mirror framing
            vec2 edge = abs(vUv * 2.0 - 1.0);
            float vig = 1.0 - smoothstep(0.76, 1.06, max(edge.x * 0.92, edge.y));
            srgb *= mix(0.76, 1.0, vig);
            gl_FragColor = vec4(clamp(srgb, 0.0, 1.0), 1.0);
          }
        `,
      });
      this.mirrorBlitScene = new THREE.Scene();
      this.mirrorBlitScene.add(new THREE.Mesh(this.mirrorBlitGeo, this.mirrorBlitMat));
    }

    this.scene.add(this.carGroup);

    this.particleTexSoft = createSoftParticleTexture();
    this.particles = this.createParticlePool(240, this.particleTexSoft, 1.85, false);
    this.sparkStreaks = new SparkStreakPool(180);
    this.wetSpray = new WetSpraySystem(300, 180);
    this.wetSpray.setViewport(this.container.clientHeight || window.innerHeight, false);
    this.ambientParticles = this.createAmbientParticlePool(420, this.particleTexSoft);
    this.scene.add(this.particles.points);
    this.scene.add(this.sparkStreaks.lines);
    this.scene.add(this.wetSpray.group);
    this.scene.add(this.ambientParticles.points);

    this.trackData = new TrackData(getTrackById(initialConfig.trackId));
    this.atmosphere = resolveWeatherAtmosphere(
      this.trackData.def,
      initialConfig.weather ?? 'golden'
    );

    this.audio.setVolume(initialSettings.masterVolume, initialSettings.muted);
    this.initStandingsWorker();
    this.initPhysicsWorker();

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundResize = this.handleResize.bind(this);
    this.boundBlur = this.clearHeldInputs.bind(this);
    this.boundVisibility = () => {
      if (document.hidden) {
        this.clearHeldInputs();
      }
    };
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    window.addEventListener('mouseup', this.boundMouseUp);
    this.renderer.domElement.addEventListener('mousedown', this.boundMouseDown);
    this.renderer.domElement.addEventListener('wheel', this.boundWheel, { passive: true });
    window.addEventListener('resize', this.boundResize);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);

    this.isLoading = true;
    this.emitLoading(true, 12, 'Loading...');
    void this.initAsync();
  }

  private emitLoading(active: boolean, progress: number, label: string): void {
    this.onLoadingChange?.({ active, progress, label });
  }

  private nextFrame(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  }

  private async yieldForPaint(): Promise<void> {
    await this.nextFrame();
  }

  private async finalizeChunkRenderReadiness(_label: string): Promise<void> {
    if (this.disposed) return;
    this.emitLoading(true, 92, 'Syncing...');
    await this.yieldForPaint();
    if (this.disposed) return;

    if (!isSoftwareGl) {
      const rAny = this.renderer as unknown as {
        compileAsync?: (s: THREE.Scene, c: THREE.Camera) => Promise<void>;
      };
      if (typeof rAny.compileAsync === 'function') {
        try {
          await Promise.race([
            rAny.compileAsync(this.scene, this.camera),
            new Promise<void>((resolve) => setTimeout(resolve, 1800)),
          ]);
        } catch {
          this.renderer.compile(this.scene, this.camera);
        }
      } else {
        this.renderer.compile(this.scene, this.camera);
      }
      if (this.disposed) return;
    }

    // Single silent warm-up frame behind loading screen for fast shader/texture upload
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.scene.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    await this.nextFrame();
    if (this.disposed) return;
    this.lastTime = performance.now();
  }

  private unloadActiveChunk(): void {
    if (this.envRig) {
      this.scene.remove(this.envRig.group);
      this.envRig.dispose();
      this.envRig = null;
    }
    if (this.showroomGroup) {
      this.scene.remove(this.showroomGroup);
      this.showroomGroup = null;
    }
    this.showroomTurntableGroup = null;
    for (const d of this.showroomDisposables) {
      d.dispose();
    }
    this.showroomDisposables = [];

    if (this.ghostSystem) {
      this.ghostSystem.detachGhostMesh(this.scene);
    }
    for (const rig of this.carRigs) {
      rig.dispose();
    }
    while (this.carGroup.children.length > 0) {
      this.carGroup.remove(this.carGroup.children[0]);
    }
    this.carRigs = [];
    this.carStates = [];
    this.prevCarPoses = [];
    this.renderCarPoses = [];
    this.sideMirrorBoundRigIdx = -1;
    this.didInitialMirrorRender = false;
    this.physicsWorkerReady = false;
    this.physicsWorkerBusy = false;

    // Hide particle pools cleanly when outside RACE_MODE / TEST_TRACK
    this.particles.points.visible = false;
    this.sparkStreaks.clear();
    this.sparkStreaks.lines.visible = false;
    this.wetSpray.clear();
    this.wetSpray.group.visible = false;
    this.ambientParticles.points.visible = false;
  }

  private buildShowroomChunk(mode: 'HOME' | 'GARAGE', preserveOrbit = false): void {
    this.unloadActiveChunk();
    this.activeChunk = mode;
    this.phase = 'opening';

    // Lightweight studio backdrop & fog (zero track, zero trees, zero AI cars)
    this.scene.background = new THREE.Color(0x0b0f17);
    this.scene.fog = new THREE.FogExp2(0x0b0f17, 0.022);
    this.hemiLight.color.setHex(0xcbe0ff);
    this.hemiLight.groundColor.setHex(0x1f2430);
    this.hemiLight.intensity = 1.05;
    this.dirLight.color.setHex(0xfff5e6);
    this.dirLight.intensity = 3.2;
    this.dirLight.position.set(10, 14, 12);
    this.dirLight.target.position.set(0, 0.6, 0);

    const group = new THREE.Group();

    // Rotating turntable platform (rotates one full circle on HOME arrival, then stands still)
    const turntable = new THREE.Group();
    const plinthGeo = new THREE.CylinderGeometry(4.45, 4.75, 0.22, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x161c26,
      roughness: 0.34,
      metalness: 0.62,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.11;
    plinth.receiveShadow = false;
    turntable.add(plinth);

    const ringGeo = new THREE.TorusGeometry(4.48, 0.032, 8, 64);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xe10600 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.01;
    turntable.add(ring);

    group.add(turntable);
    this.showroomTurntableGroup = turntable;
    this.showroomSpinTimer = preserveOrbit ? this.showroomSpinDuration : 0;

    const floorGeo = new THREE.CircleGeometry(42, 36);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0d121a,
      roughness: 0.52,
      metalness: 0.28,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.22;
    floor.receiveShadow = false;
    group.add(floor);

    // Low sleek dark plinth wall behind the turntable so the REDLINE GP panel sits right at the bottom
    const wallGeo = new THREE.BoxGeometry(24, 0.72, 0.34);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x10151e,
      roughness: 0.58,
      metalness: 0.42,
    });
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.set(0, 0.14, -5.45);
    group.add(wall);

    const wallTrimGeo = new THREE.BoxGeometry(24, 0.06, 0.38);
    const wallTrimMat = new THREE.MeshBasicMaterial({ color: 0xe10600 });
    const wallTrimTop = new THREE.Mesh(wallTrimGeo, wallTrimMat);
    wallTrimTop.position.set(0, 0.5, -5.44);
    group.add(wallTrimTop);

    const wallTrimBottom = new THREE.Mesh(wallTrimGeo, wallTrimMat);
    wallTrimBottom.position.set(0, -0.19, -5.44);
    group.add(wallTrimBottom);

    // Big REDLINE GP panel positioned down at the bottom behind the wall (clean title only)
    const panelCanvas = document.createElement('canvas');
    panelCanvas.width = 1024;
    panelCanvas.height = 256;
    const pctx = panelCanvas.getContext('2d');
    if (pctx) {
      const bg = pctx.createLinearGradient(0, 0, 1024, 256);
      bg.addColorStop(0, '#090c12');
      bg.addColorStop(0.52, '#121722');
      bg.addColorStop(1, '#0b0f17');
      pctx.fillStyle = bg;
      pctx.fillRect(0, 0, 1024, 256);

      // Subtle diagonal racing carbon stripes
      pctx.strokeStyle = 'rgba(255,255,255,0.035)';
      pctx.lineWidth = 10;
      for (let sx = -256; sx < 1280; sx += 44) {
        pctx.beginPath();
        pctx.moveTo(sx, 256);
        pctx.lineTo(sx + 180, 0);
        pctx.stroke();
      }

      // Red motorsport accent bar & slash
      pctx.fillStyle = '#e10600';
      pctx.fillRect(0, 0, 1024, 10);
      pctx.fillRect(0, 246, 1024, 10);
      pctx.beginPath();
      pctx.moveTo(62, 224);
      pctx.lineTo(96, 32);
      pctx.lineTo(122, 32);
      pctx.lineTo(88, 224);
      pctx.closePath();
      pctx.fill();

      // Main big title centered cleanly: REDLINE GP
      pctx.textAlign = 'center';
      pctx.textBaseline = 'middle';
      pctx.font = 'italic 900 156px "Barlow Condensed", "Arial Narrow", Impact, sans-serif';
      pctx.fillStyle = '#ffffff';
      pctx.fillText('REDLINE', 455, 134);
      pctx.fillStyle = '#e10600';
      pctx.fillText('GP', 835, 134);

      // Subtle crisp outer border
      pctx.strokeStyle = 'rgba(225,6,0,0.5)';
      pctx.lineWidth = 4;
      pctx.strokeRect(2, 2, 1020, 252);
    }
    const panelTex = new THREE.CanvasTexture(panelCanvas);
    panelTex.colorSpace = THREE.SRGBColorSpace;
    panelTex.anisotropy = 2;

    const panelGeo = new THREE.PlaneGeometry(18.2, 4.55);
    const panelMat = new THREE.MeshBasicMaterial({ map: panelTex, side: THREE.DoubleSide });
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.position.set(0, 2.08, -6.15);
    group.add(panel);

    const panelFrameGeo = new THREE.BoxGeometry(18.55, 4.88, 0.22);
    const panelFrameMat = new THREE.MeshStandardMaterial({
      color: 0x0b0e14,
      roughness: 0.45,
      metalness: 0.7,
    });
    const panelFrame = new THREE.Mesh(panelFrameGeo, panelFrameMat);
    panelFrame.position.set(0, 2.08, -6.28);
    group.add(panelFrame);

    const pylonGeo = new THREE.BoxGeometry(0.45, 5.1, 0.45);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x151b26,
      roughness: 0.4,
      metalness: 0.65,
    });
    const pylonL = new THREE.Mesh(pylonGeo, pylonMat);
    pylonL.position.set(-9.4, 2.1, -6.25);
    const pylonR = new THREE.Mesh(pylonGeo, pylonMat);
    pylonR.position.set(9.4, 2.1, -6.25);
    group.add(pylonL, pylonR);

    this.showroomDisposables.push(
      plinthGeo,
      plinthMat,
      ringGeo,
      ringMat,
      floorGeo,
      floorMat,
      wallGeo,
      wallMat,
      wallTrimGeo,
      wallTrimMat,
      panelTex,
      panelGeo,
      panelMat,
      panelFrameGeo,
      panelFrameMat,
      pylonGeo,
      pylonMat
    );
    this.scene.add(group);
    this.showroomGroup = group;

    // Build ONLY the single player RB22 hero car (reusing cached rb22.glb template!)
    const team = resolveTeamInfo(this.raceConfig.teamId, this.raceConfig.customLivery);
    const driver = team.drivers[this.raceConfig.driverIndex] ?? team.drivers[0];
    const tire: TireCompound = this.raceConfig.startTire ?? 'soft';
    const rig = buildF1Car(
      team,
      driver,
      tire,
      this.sharedAssets,
      true,
      false,
      'hero',
      false,
      false
    );
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);
    this.carGroup.add(rig.root);
    this.carRigs.push(rig);
    this.prevCarPoses.push({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
    this.renderCarPoses.push({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
    this.carStates.push({
      id: `${team.id}-${driver.code}`,
      team,
      driver,
      isPlayer: true,
      isPlayer2: false,
      playerNum: 1,
      index: 0,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      airborne: false,
      tunnelArcVel: 0,
      yaw: 0,
      angularVel: 0,
      speed: 0,
      measuredSpeedMs: 0,
      odometerMeters: 0,
      pitch: 0,
      roll: 0,
      wheelSpin: 0,
      s: 0,
      prevS: 0,
      lateral: 0,
      surface: 'asphalt',
      trackIdx: 0,
      steerRaw: 0,
      steerAngle: 0,
      throttleRaw: 0,
      brakeRaw: 0,
      throttleActual: 0,
      brakeActual: 0,
      gear: 1,
      rpm: IDLE_RPM,
      shiftCooldown: 0,
      ersCharge: 1.0,
      ersActive: false,
      drsRequested: false,
      drsZone: false,
      drsAvailable: false,
      drsActive: false,
      aeroState: 'laminar',
      slipstreamFactor: 0,
      turbulenceFactor: 0,
      buffetPhase: 0,
      slipMag: 0,
      tire,
      tireWear: 1.0,
      tireTemp: TIRE_SPECS[tire].optimalTemp,
      fuelKg: 10,
      inPitLane: false,
      pitLimiter: false,
      pitRequested: false,
      pitNextTire: tire === 'soft' ? 'medium' : 'hard',
      pitStopped: false,
      pitTimer: 0,
      pitStopCount: 0,
      mandatoryStopDone: false,
      lap: 1,
      totalProgress: 0,
      currentLapTime: 0,
      lastLapTime: 0,
      bestLapTime: 0,
      sector: 1,
      penaltySec: 0,
      trackWarnings: 0,
      offTrackTimer: 0,
      pitSpeedPenalized: false,
      wrongWay: false,
      wrongWayTimer: 0,
      stewardPoints: 0,
      driveThroughPending: false,
      disqualified: false,
      finished: false,
      finishTime: 0,
      jumpStart: false,
      lastDrsGapCheckSec: 0,
      drsEligibleForZone: false,
      downforceKg: 0,
      gravityLoadKg: 808,
      invertedAngleDeg: 0,
      detachedFromCeiling: false,
      aiSkill: 0,
      aiTargetOffset: 0,
      aiLaneTimer: 0,
      aiMistakeOffset: 0,
      checkpointMask: 0,
    });

    if (mode === 'GARAGE') {
      if (!preserveOrbit) {
        this.garageOrbitYaw = 0.68;
        this.garageOrbitDist = 6.9;
      }
    } else {
      this.elapsedOpening = 0;
    }

    // Snap camera immediately to hero car
    this.camera.up.set(0, 1, 0);
    const angle = mode === 'GARAGE' ? this.garageOrbitYaw : 0.62;
    const dist = mode === 'GARAGE' ? this.garageOrbitDist : 7.2;
    this.camPos.set(Math.sin(angle) * dist, 1.85, Math.cos(angle) * dist);
    this.camLook.set(mode === 'GARAGE' ? 1.15 : 0, 0.58, 0.15);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.fov = 44;
    this.camera.updateProjectionMatrix();
  }

  public getActiveChunk(): AppChunk {
    return this.activeChunk;
  }

  public async enterGarage(): Promise<void> {
    this.clearHeldInputs();
    this.isLoading = true;
    this.emitLoading(true, 32, 'Loading...');
    await this.yieldForPaint();
    if (this.disposed) return;

    this.buildShowroomChunk('GARAGE');
    await this.finalizeChunkRenderReadiness('Syncing...');
    if (this.disposed) return;

    this.isLoading = false;
    this.emitTelemetry(true);
    this.emitLoading(false, 100, 'Ready');
  }

  private enterResultsChunk(noticeTitle: string, noticeSubtitle: string): void {
    if (this.activeChunk === 'RESULTS') return;
    // Capture final standings & snapshot BEFORE unloading 3D track geometry & AI cars!
    this.phase = 'finished';
    this.pushNotice(noticeTitle, noticeSubtitle, 'success', 4.5);
    this.emitTelemetry(true);

    // Immediately unload heavy 3D track, AI cars, particles, and idle workers
    this.unloadActiveChunk();
    this.activeChunk = 'RESULTS';
    this.scene.background = new THREE.Color(0x080a0f);
    this.renderer.setClearColor(0x080a0f, 1);
    this.renderer.clear();
  }

  private async initAsync(): Promise<void> {
    if (this.disposed) return;
    await this.yieldForPaint();
    if (this.disposed) return;

    this.emitLoading(true, 20, 'Loading...');
    await this.yieldForPaint();
    if (this.disposed) return;

    // Preload models/rb.glb template once and keep cached across all 5 chunks
    await Promise.race([
      preloadRB22Model().catch(() => null),
      new Promise<void>((resolve) => setTimeout(resolve, 10000)),
    ]);
    if (this.disposed) return;

    this.emitLoading(true, 62, 'Loading...');
    await this.yieldForPaint();
    if (this.disposed) return;

    // HOME chunk: lightweight studio preview with ONLY the player car (zero track / zero AI cars)
    this.buildShowroomChunk('HOME');

    this.emitLoading(true, 80, 'Syncing...');
    await this.yieldForPaint();
    if (this.disposed) return;

    // Post-processing / bloom disabled unconditionally for integrated GPU clarity & zero rear speed glow
    this.postProcessing = null;

    await this.finalizeChunkRenderReadiness('Syncing...');
    if (this.disposed) return;

    this.engineReady = true;
    this.isLoading = false;
    this.emitTelemetry(true);
    this.loop();
    this.emitLoading(false, 100, 'Ready');
  }

  private getEffectiveShadows(s: ControlSettings): GraphicsOptionLevel {
    return s.shadows ?? VISUAL_PRESET_DEFAULTS[s.quality].shadows;
  }

  private getEffectiveReflections(s: ControlSettings): GraphicsOptionLevel {
    return s.reflections ?? VISUAL_PRESET_DEFAULTS[s.quality].reflections;
  }

  private getEffectiveDetail(s: ControlSettings): DetailLevel {
    return s.detailLevel ?? VISUAL_PRESET_DEFAULTS[s.quality].detailLevel;
  }

  private getEffectiveMirrors(s: ControlSettings): boolean {
    return s.mirrors ?? VISUAL_PRESET_DEFAULTS[s.quality].mirrors;
  }

  private getEffectiveRainEffects(s: ControlSettings): boolean {
    return s.rainEffects ?? VISUAL_PRESET_DEFAULTS[s.quality].rainEffects;
  }

  private getEffectiveExposure(): number {
    const preset = this.atmosphere.preset;
    const baseWeather =
      this.atmosphere.exposure *
      (preset === 'golden' ? 1.08 : preset === 'rain' ? 1.08 : preset === 'overcast' ? 1.02 : 1.05);
    const userExposure = this.settings.exposure ?? 1.0;
    const userGamma = this.settings.gamma ?? 1.0;
    const gammaGain = Math.pow(Math.max(0.5, userGamma), 1.15);
    return THREE.MathUtils.clamp(baseWeather * userExposure * gammaGain, 0.45, 2.25);
  }

  private getEffectiveEnvIntensity(): number {
    const refl = this.getEffectiveReflections(this.settings);
    const reflMul = refl === 'off' ? 0.24 : refl === 'low' ? 0.65 : 1.0;
    const presetBase =
      this.atmosphere.preset === 'rain'
        ? 1.45
        : this.atmosphere.preset === 'golden'
          ? 1.28
          : this.atmosphere.preset === 'overcast'
            ? 0.78
            : 0.96;
    return presetBase * reflMul;
  }

  private getTargetDpr(_s: ControlSettings): number {
    return 1;
  }

  private initStandingsWorker(): void {
    if (typeof Worker === 'undefined') return;
    try {
      this.standingsWorker = new Worker(
        new URL('./telemetryWorker.ts', import.meta.url),
        { type: 'module' }
      );
      this.standingsWorker.onmessage = (e: MessageEvent<StandingsWorkerResponse>) => {
        this.workerBusy = false;
        if (!this.disposed) {
          this.latestWorkerResult = e.data;
        }
      };
      this.standingsWorker.onerror = () => {
        this.workerBusy = false;
        this.standingsWorker?.terminate();
        this.standingsWorker = null;
      };
    } catch {
      this.standingsWorker = null;
    }
  }

  private initPhysicsWorker(): void {
    if (typeof Worker === 'undefined') return;
    try {
      this.sharedViews = createSharedTelemetryBuffer(true);
      this.physicsWorker = new Worker(
        new URL('./physicsWorker.ts', import.meta.url),
        { type: 'module' }
      );
      this.physicsWorker.onmessage = (e: MessageEvent<PhysicsWorkerEvent>) => {
        this.physicsWorkerBusy = false;
        if (this.disposed) return;
        const msg = e.data;
        if (!msg || msg.type !== 'sync') return;
        if (msg.fallbackBuffer) {
          this.sharedViews = attachSharedTelemetryViews(msg.fallbackBuffer, false);
          this.returnFallbackBuffer = msg.fallbackBuffer;
        }
        if (msg.carMeta) {
          this.workerLastMeta = msg.carMeta;
        }
        this.handleWorkerEvents(msg);
      };
      this.physicsWorker.onerror = () => {
        this.physicsWorkerBusy = false;
        this.physicsWorkerReady = false;
        this.physicsWorker?.terminate();
        this.physicsWorker = null;
      };
    } catch {
      this.physicsWorker = null;
      this.physicsWorkerReady = false;
    }
  }

  private syncPhysicsWorkerInit(): void {
    if (!this.physicsWorker || this.carStates.length === 0) return;
    try {
      this.sharedViews = createSharedTelemetryBuffer(true);
      this.returnFallbackBuffer = this.sharedViews.isShared
        ? undefined
        : (this.sharedViews.buffer as ArrayBuffer);
      this.lastSharedSeq = -1;
      this.physicsWorkerBusy = false;
      this.workerLastMeta = undefined;
      const isTesting = Boolean(this.raceConfig.isTestingGround);
      const carsPayload: PhysicsWorkerCarInit[] = this.carStates.map((c) => ({
        id: c.id,
        team: c.team,
        driver: c.driver,
        isPlayer: c.isPlayer,
        isPlayer2: Boolean(c.isPlayer2),
        playerNum: c.playerNum,
        index: c.index,
        x: c.x,
        y: c.y,
        z: c.z,
        yaw: c.yaw,
        s: c.s,
        lateral: c.lateral,
        tire: c.tire,
        fuelKg: c.fuelKg,
        isTesting,
      }));
      const cmd: PhysicsWorkerCommand = {
        type: 'init',
        buffer: this.sharedViews.buffer,
        isShared: this.sharedViews.isShared,
        trackId: this.trackData.def.id,
        raceConfig: this.raceConfig,
        settings: this.settings,
        cars: carsPayload,
      };
      this.physicsWorker.postMessage(cmd);
      this.physicsWorkerReady = true;
    } catch {
      this.physicsWorkerReady = false;
    }
  }

  private phaseToCode(): number {
    if (this.phase === 'opening') return 0;
    if (this.phase === 'countdown') return 1;
    if (this.phase === 'racing') return 2;
    if (this.phase === 'testing') return 3;
    if (this.phase === 'paused') return 4;
    return 5;
  }

  private readSharedBufferToCars(): boolean {
    const v = this.sharedViews;
    if (!v) return false;
    const seq = readSharedSeq(v);
    if ((seq & 1) === 1 || seq === this.lastSharedSeq) return false;
    this.lastSharedSeq = seq;

    // Sync weather FSM state driven by worker
    this.weatherState.wetness = v.headerF32[HDR_F32.WETNESS];
    this.weatherState.cloudCoverage = v.headerF32[HDR_F32.CLOUD_COVERAGE];
    this.weatherState.sunElevationDeg = v.headerF32[HDR_F32.SUN_ELEVATION_DEG];
    this.weatherState.sunAzimuthOffsetDeg = v.headerF32[HDR_F32.SUN_AZIMUTH_OFFSET_DEG];
    this.weatherState.ambientTempC = v.headerF32[HDR_F32.AMBIENT_TEMP_C];
    this.weatherState.trackTempC = v.headerF32[HDR_F32.TRACK_TEMP_C];
    this.weatherState.gripFactor = v.headerF32[HDR_F32.GRIP_FACTOR];
    if (this.phase === 'racing' || this.phase === 'testing') {
      this.raceElapsed = Math.max(this.raceElapsed, v.headerF32[HDR_F32.RACE_ELAPSED]);
    }

    const data = v.carsF32;
    const count = Math.min(this.carStates.length, 28);
    const meta = this.workerLastMeta;
    for (let i = 0; i < count; i++) {
      const c = this.carStates[i];
      const base = i * FLOATS_PER_CAR;
      const flags = data[base + CAR_SLOT.FLAGS_BITS] | 0;
      c.x = data[base + CAR_SLOT.X];
      c.y = data[base + CAR_SLOT.Y];
      c.z = data[base + CAR_SLOT.Z];
      c.yaw = data[base + CAR_SLOT.YAW];
      c.pitch = data[base + CAR_SLOT.PITCH];
      c.roll = data[base + CAR_SLOT.ROLL];
      c.vx = data[base + CAR_SLOT.VX];
      c.vy = data[base + CAR_SLOT.VY];
      c.vz = data[base + CAR_SLOT.VZ];
      c.speed = data[base + CAR_SLOT.SPEED_MS];
      c.measuredSpeedMs = Math.abs(c.speed) < 0.08 && data[base + CAR_SLOT.THROTTLE] < 0.02 ? 0 : Math.abs(c.speed);
      c.wheelSpin = data[base + CAR_SLOT.WHEEL_SPIN];
      c.steerAngle = data[base + CAR_SLOT.STEER_ANGLE];
      c.steerRaw = data[base + CAR_SLOT.STEER_RAW];
      c.throttleActual = data[base + CAR_SLOT.THROTTLE];
      c.brakeActual = data[base + CAR_SLOT.BRAKE];
      c.gear = Math.round(data[base + CAR_SLOT.GEAR]);
      c.rpm = data[base + CAR_SLOT.RPM];
      c.ersCharge = data[base + CAR_SLOT.ERS_CHARGE];
      c.ersActive = data[base + CAR_SLOT.ERS_ACTIVE] > 0.5;
      c.drsActive = data[base + CAR_SLOT.DRS_ACTIVE] > 0.5;
      c.drsZone = data[base + CAR_SLOT.DRS_ZONE] > 0.5;
      c.slipMag = data[base + CAR_SLOT.SLIP_MAG];
      c.surface = decodeSurface(data[base + CAR_SLOT.SURFACE_CODE]);
      c.tire = decodeTire(data[base + CAR_SLOT.TIRE_CODE]);
      c.tireWear = data[base + CAR_SLOT.TIRE_WEAR];
      c.tireTemp = data[base + CAR_SLOT.TIRE_TEMP];
      c.fuelKg = data[base + CAR_SLOT.FUEL_KG];
      c.inPitLane = (flags & FLAG_BIT.IN_PIT_LANE) !== 0;
      c.pitLimiter = (flags & FLAG_BIT.PIT_LIMITER) !== 0;
      c.pitRequested = (flags & FLAG_BIT.PIT_REQUESTED) !== 0;
      c.pitStopped = (flags & FLAG_BIT.PIT_STOPPED) !== 0;
      c.wrongWay = (flags & FLAG_BIT.WRONG_WAY) !== 0;
      c.finished = (flags & FLAG_BIT.FINISHED) !== 0;
      c.jumpStart = (flags & FLAG_BIT.JUMP_START) !== 0;
      c.airborne = (flags & FLAG_BIT.AIRBORNE) !== 0;
      c.detachedFromCeiling = (flags & FLAG_BIT.DETACHED) !== 0;
      c.mandatoryStopDone = (flags & FLAG_BIT.MANDATORY_STOP_DONE) !== 0;
      c.pitSpeedPenalized = (flags & FLAG_BIT.PIT_SPEED_PENALIZED) !== 0;
      c.drsAvailable = (flags & FLAG_BIT.DRS_AVAILABLE) !== 0;
      c.disqualified = (flags & FLAG_BIT.DISQUALIFIED) !== 0;
      c.driveThroughPending = (flags & FLAG_BIT.DRIVE_THROUGH) !== 0;
      c.lap = Math.round(data[base + CAR_SLOT.LAP]);
      c.totalProgress = data[base + CAR_SLOT.TOTAL_PROGRESS];
      c.s = ((c.totalProgress % 1) + 1) % 1;
      c.trackIdx = this.trackData.sampleIndex(c.s);
      c.currentLapTime = data[base + CAR_SLOT.CURRENT_LAP_S];
      c.odometerMeters = data[base + CAR_SLOT.ODOMETER_M];
      if (meta && meta[i]) {
        const m = meta[i];
        c.bestLapTime = m.bestLapTime;
        c.lastLapTime = m.lastLapTime;
        c.penaltySec = m.penaltySec;
        c.trackWarnings = m.trackWarnings;
        c.pitStopCount = m.pitStopCount;
        c.pitTimer = m.pitTimer;
        c.finishTime = m.finishTime;
        c.sector = m.sector;
        c.downforceKg = m.downforceKg;
        c.gravityLoadKg = m.gravityLoadKg;
        c.slipstreamFactor = m.slipstreamFactor;
        c.turbulenceFactor = m.turbulenceFactor;
        if (m.stewardPoints !== undefined) c.stewardPoints = m.stewardPoints;
        if (m.dsqReason !== undefined) c.dsqReason = m.dsqReason;
        if (m.drsOpenFrac !== undefined) c.drsOpenFrac = m.drsOpenFrac;
        if (m.brakeHealth !== undefined) c.brakeHealth = m.brakeHealth;
        if (m.brakesFailed !== undefined) c.brakesFailed = m.brakesFailed;
      }
    }
    return true;
  }

  private handleWorkerEvents(msg: PhysicsWorkerEvent): void {
    this.readSharedBufferToCars();
    if (msg.hitWallMax > 0.06) {
      this.audio.playCollision(msg.hitWallMax);
      this.impactShake = Math.max(this.impactShake, Math.min(1, msg.hitWallMax));
      if (this.phase === 'testing' && this.labDamage && msg.hitWallMax >= 0.14) {
        const pIdx = this.getPlayerIndex();
        const p = pIdx >= 0 ? this.carStates[pIdx] : null;
        const pRig = pIdx >= 0 ? this.carRigs[pIdx] : null;
        if (p && pRig) {
          const dx = msg.hitWallX - p.x;
          const dz = msg.hitWallZ - p.z;
          const fx = Math.sin(p.yaw);
          const fz = Math.cos(p.yaw);
          const rx = Math.cos(p.yaw);
          const rz = -Math.sin(p.yaw);
          this.labDamage.applyImpact(pRig, msg.hitWallMax, dx * rx + dz * rz, dx * fx + dz * fz);
        }
      }
      const spCount = Math.min(16, 5 + Math.round(msg.hitWallMax * 11));
      for (let sp = 0; sp < spCount; sp++) {
        this.spawnSpark(
          msg.hitWallX + (Math.random() - 0.5) * 0.35,
          msg.hitWallY + Math.random() * 0.22,
          msg.hitWallZ + (Math.random() - 0.5) * 0.35,
          (Math.random() - 0.5) * 10,
          1.8 + Math.random() * 4.8,
          (Math.random() - 0.5) * 10,
          0.24 + Math.random() * 0.28
        );
      }
    }
    this.wallScrapeLevel = msg.scrapeMax ?? 0;
    this.brakeLockActive = Boolean(msg.brakeLock);
    this.boostPadActive = Boolean(msg.boostActive);
    if (msg.boostTriggered) {
      this.audio.playBoostPad();
      this.impactShake = Math.max(this.impactShake, 0.28);
    }
    if ((msg.scrapeMax ?? 0) > 0.05) {
      const sCount = Math.min(8, 2 + Math.round((msg.scrapeMax ?? 0) * 6));
      for (let sp = 0; sp < sCount; sp++) {
        this.spawnSpark(
          (msg.scrapeX ?? 0) + (Math.random() - 0.5) * 0.18,
          (msg.scrapeY ?? 0.34) + (Math.random() - 0.1) * 0.16,
          (msg.scrapeZ ?? 0) + (Math.random() - 0.5) * 0.18,
          (Math.random() - 0.5) * 6.5,
          1.2 + Math.random() * 3.8,
          (Math.random() - 0.5) * 6.5,
          0.18 + Math.random() * 0.16
        );
      }
    }
    if (msg.bumpMax > 0.08) {
      this.audio.playCollision(msg.bumpMax);
    }
    if (msg.crossedLineCars && msg.crossedLineCars.length > 0) {
      for (let i = 0; i < msg.crossedLineCars.length; i++) {
        const ev = msg.crossedLineCars[i];
        const carRef = this.carStates.find((c) => c.id === ev.carId);
        this.lapHistory.push({
          carId: ev.carId,
          driverCode: carRef?.driver.code ?? ev.carId,
          teamColor:
            carRef?.team.primaryColor === '#161b18'
              ? carRef.team.secondaryColor
              : (carRef?.team.primaryColor ?? '#e10600'),
          isPlayer: Boolean(carRef?.isPlayer),
          lap: ev.lap,
          position: ev.position,
          lapTimeMs: ev.lapTimeMs,
          sector1Ms: ev.sector1Ms,
          sector2Ms: ev.sector2Ms,
          sector3Ms: ev.sector3Ms,
          tire: ev.tire,
          pitted: ev.pitted,
        });
      }
    }
    if (msg.crossedLinePlayer) {
      const p = this.getPlayerCar();
      if (p) {
        const minLapMs = Math.round(getMinPhysicalLapSec(this.trackData.totalLength) * 1000);
        const lapMs = Math.round(p.lastLapTime * 1000);
        if (lapMs >= minLapMs) {
          if (this.raceConfig.sessionMode === 'time_trial' && this.ghostSystem) {
            const newGhost = this.ghostSystem.commitLapIfBest(lapMs, true);
            if (newGhost) {
              this.pushNotice('NEW GHOST SAVED', formatLapMs(lapMs), 'success', 3.0);
            }
          }
          const isNewPb = saveBestLap(
            this.trackData.def.id,
            lapMs,
            minLapMs
          );
          if (isNewPb && p.lastLapTime === p.bestLapTime) {
            this.pushNotice('NEW PERSONAL BEST', formatLapMs(p.lastLapTime * 1000), 'success', 2.8);
          }
        }
        if (p.finished) {
          this.enterResultsChunk('CHEQUERED FLAG', 'Race complete — view standings');
          return;
        }
      }
    }
    if (msg.crossedLinePlayer2) {
      const p2 = this.getPlayer2Car();
      if (p2?.finished) {
        this.enterResultsChunk('CHEQUERED FLAG', 'Player 2 finished — view standings');
        return;
      }
    }
    if (msg.incidents.length > 0) {
      for (const inc of msg.incidents) {
        const culprit = this.carStates.find((c) => c.id === inc.culpritId);
        const victim = this.carStates.find((c) => c.id === inc.victimId);
        if (!culprit || !victim) continue;
        const culpritTag = culprit.isPlayer ? 'YOU' : culprit.isPlayer2 ? 'P2' : culprit.driver.code;
        const victimTag = victim.isPlayer ? 'YOU' : victim.isPlayer2 ? 'P2' : victim.driver.code;
        if (inc.severity === 'dsq') {
          this.blackFlagTimer = 6.5;
          this.blackFlagBanner = {
            culpritCode: culprit.driver.code,
            teamShort: culprit.team.shortName,
            reason: inc.reason,
            isPlayer: culprit.isPlayer || Boolean(culprit.isPlayer2),
          };
          this.pushNotice(
            `BLACK FLAG · ${culpritTag} DISQUALIFIED`,
            `${inc.reason} — removed from classification`,
            'penalty',
            6.5
          );
        } else if (inc.severity === 'drive_through') {
          this.pushNotice(
            `DRIVE-THROUGH PENALTY · ${culpritTag}`,
            `${inc.reason} (${victimTag}) — serve in pit lane`,
            'penalty',
            5.0
          );
        } else if (inc.severity === 'red_flag') {
          this.redFlagTimer = 4.6;
          this.redFlagReason = `${culpritTag} & ${victimTag} — ${inc.reason}`;
          this.pushNotice(
            `RED FLAG · ${culpritTag} +10.0s`,
            `Stewards suspended race after heavy contact with ${victimTag}`,
            'penalty',
            4.6
          );
        } else if (inc.severity === 'penalty_10s') {
          this.pushNotice(`FIA STEWARDS · ${culpritTag} +10.0s`, `${inc.reason} (${victimTag})`, 'penalty', 4.2);
        } else if (inc.severity === 'penalty_5s') {
          this.pushNotice(`FIA STEWARDS · ${culpritTag} +5.0s`, `${inc.reason} (${victimTag})`, 'penalty', 3.8);
        } else {
          this.pushNotice(`STEWARDS WARNING · ${culpritTag}`, `${inc.reason} with ${victimTag}`, 'warning', 2.8);
        }
      }
    }
  }

  private createParticlePool(
    count: number,
    map: THREE.CanvasTexture,
    size: number,
    additive: boolean
  ): ParticlePool {
    const ring = new TypedParticleRing(count);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(ring.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(ring.col, 3));
    const mat = new THREE.PointsMaterial({
      size,
      map,
      vertexColors: true,
      transparent: true,
      opacity: additive ? 0.95 : 0.62,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    return { points, ring };
  }

  private createAmbientParticlePool(
    count: number,
    map: THREE.CanvasTexture
  ): AmbientParticlePool {
    const pos = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    const speed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 68;
      pos[i * 3 + 1] = Math.random() * 26 - 2;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 68;
      phase[i] = Math.random() * Math.PI * 2;
      speed[i] = 0.6 + Math.random() * 0.9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const material = new THREE.PointsMaterial({
      size: 0.42,
      map,
      color: 0xffd480,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    return { points, pos, phase, speed, count, material };
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    ttl = 0.65
  ): void {
    this.particles.ring.spawn(x, y, z, vx, vy, vz, r, g, b, ttl);
  }

  private spawnSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    ttl = 0.28,
    groundY = y - 0.08
  ): void {
    this.sparkStreaks.spawn(x, y, z, vx, vy, vz, ttl, groundY);
  }

  private stepPool(p: ParticlePool, dt: number, gravity: number): void {
    if (p.ring.step(dt, gravity)) {
      p.points.geometry.attributes.position.needsUpdate = true;
      p.points.geometry.attributes.color.needsUpdate = true;
    }
  }

  private stepParticles(dt: number): void {
    this.stepPool(this.particles, dt, 0.55);
    this.sparkStreaks.step(dt);
    this.wetSpray.step(dt);

    // Camera-centered ambient weather particle volume (scaled by quality preset; frozen when paused)
    const ap = this.ambientParticles;
    const atmo = this.atmosphere;
    const isRain = atmo.ambientParticles === 'rain' && atmo.ambientCount > 0;
    const qCap =
      this.settings.quality === 'low' ? 90 : this.settings.quality === 'medium' ? 220 : ap.count;
    const activeCount = isRain ? Math.min(ap.count, atmo.ambientCount, qCap) : 0;
    ap.points.visible = activeCount > 0;
    ap.points.geometry.setDrawRange(0, activeCount);
    if (activeCount === 0 || this.phase === 'paused') return;

    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;

    const span = atmo.ambientParticles === 'rain' ? 54 : 68;
    const half = span * 0.5;
    const hSpan = atmo.ambientParticles === 'rain' ? 28 : 22;
    const t = this.elapsedOpening + this.raceElapsed;

    for (let i = 0; i < activeCount; i++) {
      const idx = i * 3;
      let px = ap.pos[idx];
      let py = ap.pos[idx + 1];
      let pz = ap.pos[idx + 2];

      // In engine.ts -> stepParticles(dt) (around line 397):
      if (atmo.ambientParticles === 'rain') {
        py -= (26 + ap.speed[i] * 14) * dt;
        px -= 3.2 * dt;
      } else {
        // Sleek horizontal crosswind breeze instead of floating flakes
        px += (14.0 + ap.speed[i] * 8.0) * dt;
        pz += (4.5 + Math.sin(t * 0.5 + ap.phase[i]) * 2.0) * dt;
      }


      // Wrap seamlessly around camera position
      while (px - cx > half) px -= span;
      while (px - cx < -half) px += span;
      while (pz - cz > half) pz -= span;
      while (pz - cz < -half) pz += span;
      while (py - cy > hSpan * 0.65) py -= hSpan;
      while (py - cy < -hSpan * 0.35) py += hSpan;

      ap.pos[idx] = px;
      ap.pos[idx + 1] = py;
      ap.pos[idx + 2] = pz;
    }
    ap.points.geometry.attributes.position.needsUpdate = true;
  }

  private clearAllReleaseTimers(): void {
    for (const key of Object.keys(this.releaseTimers)) {
      window.clearTimeout(this.releaseTimers[key]);
      delete this.releaseTimers[key];
    }
  }

  private cancelKeyRelease(key: string): void {
    const id = this.releaseTimers[key];
    if (id !== undefined) {
      window.clearTimeout(id);
      delete this.releaseTimers[key];
    }
  }

  private scheduleKeyRelease(key: string, fn: () => void, delayMs = 38): void {
    this.cancelKeyRelease(key);
    this.releaseTimers[key] = window.setTimeout(() => {
      delete this.releaseTimers[key];
      fn();
    }, delayMs);
  }

  private clearHeldInputs(): void {
    this.clearAllReleaseTimers();
    this.input.throttleHeld = false;
    this.input.brakeHeld = false;
    this.input.reverseHeld = false;
    this.input.leftHeld = false;
    this.input.rightHeld = false;
    this.input.drsHeld = false;
    this.input.ersHeld = false;
    this.input.lookBackHeld = false;
    this.input.mouseSteer = null;

    this.inputP2.throttleHeld = false;
    this.inputP2.brakeHeld = false;
    this.inputP2.reverseHeld = false;
    this.inputP2.leftHeld = false;
    this.inputP2.rightHeld = false;
    this.inputP2.drsHeld = false;
    this.inputP2.ersHeld = false;
    this.inputP2.lookBackHeld = false;
    this.inputP2.mouseSteer = null;

    this.freeCamKeys.fwd = false;
    this.freeCamKeys.back = false;
    this.freeCamKeys.left = false;
    this.freeCamKeys.right = false;
    this.freeCamKeys.up = false;
    this.freeCamKeys.down = false;
    this.freeCamKeys.fast = false;
    this.freeCamDragging = false;
  }

  private bakeSkyEnvironment(atmo: WeatherAtmosphere): void {
    // Rich HDR sky, layered clouds, distant hills/harbour horizon, and asphalt ground bounce
    const envBuilt = createReflectionEnvironmentScene(atmo, this.trackData.def);
    const envScene = envBuilt.scene;

    // Single sun-aligned HDR highlight lobe so glossy clearcoat reflections originate strictly from the sun
    const stripGeo = new THREE.PlaneGeometry(18, 3.2);
    const stripColor = new THREE.Color(atmo.sunColor);
    const stripIntensity = atmo.preset === 'rain' ? 0.35 : atmo.preset === 'overcast' ? 0.95 : 2.6;
    const stripMat = new THREE.MeshBasicMaterial({
      color: stripColor.multiplyScalar(stripIntensity),
      side: THREE.DoubleSide,
    });
    const envElev = THREE.MathUtils.degToRad(Math.max(12, atmo.sunElevation));
    const envAz = THREE.MathUtils.degToRad(atmo.sunAzimuth);
    const stripA = new THREE.Mesh(stripGeo, stripMat);
    stripA.position.set(
      Math.cos(envElev) * Math.sin(envAz) * 16,
      Math.sin(envElev) * 16,
      Math.cos(envElev) * Math.cos(envAz) * 16
    );
    stripA.lookAt(0, 0, 0);
    envScene.add(stripA);

    const nextTarget = this.pmremGenerator.fromScene(envScene, 0.022);
    if (this.pmremTarget) {
      this.pmremTarget.dispose();
    }
    this.pmremTarget = nextTarget;
    this.scene.environment = nextTarget.texture;
    this.scene.environmentIntensity = this.getEffectiveEnvIntensity();

    envBuilt.dispose();
    stripGeo.dispose();
    stripMat.dispose();
  }

  private applyWeather(preset: WeatherPreset): void {
    setWeatherTarget(this.weatherState, preset);
    this.physicsWorker?.postMessage({ type: 'weather', preset } satisfies PhysicsWorkerCommand);
    const atmo = resolveWeatherAtmosphere(this.trackData.def, preset);
    this.atmosphere = atmo;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.set(atmo.skyHorizon);
    } else {
      this.scene.background = _scratchColor.set(atmo.skyHorizon).clone();
    }
    this.scene.fog = new THREE.FogExp2(atmo.fogColor, atmo.fogDensity);
    this.hemiLight.color.set(atmo.hemiSky);
    this.hemiLight.groundColor.set(atmo.hemiGround);
    this.hemiLight.intensity = atmo.hemiIntensity;
    this.dirLight.color.set(atmo.sunColor);
    this.dirLight.intensity = atmo.sunIntensity;
    this.renderer.toneMappingExposure = this.getEffectiveExposure();
    if (this.mirrorBlitMat) {
      this.mirrorBlitMat.uniforms.uExposure.value = this.renderer.toneMappingExposure;
    }

    const elevRad = THREE.MathUtils.degToRad(atmo.sunElevation);
    const azRad = THREE.MathUtils.degToRad(atmo.sunAzimuth);
    const sx = Math.cos(elevRad) * Math.sin(azRad);
    const sy = Math.sin(elevRad);
    const sz = Math.cos(elevRad) * Math.cos(azRad);
    this.dirLight.position.set(sx * 140, sy * 140, sz * 140);
    this.dirLight.shadow.radius =
      preset === 'clear' ? 1.4 : preset === 'golden' ? 1.8 : preset === 'overcast' ? 3.2 : 3.6;
    this.rimLight.intensity = 0;

    this.bakeSkyEnvironment(atmo);
    this.postProcessing?.applyWeather(preset);

    const ap = this.ambientParticles;
    const showAmbient =
      this.getEffectiveRainEffects(this.settings) &&
      atmo.ambientParticles === 'rain' &&
      atmo.ambientCount > 0;
    ap.points.visible = showAmbient;
    ap.material.color.set(atmo.ambientColor);
    ap.material.opacity = showAmbient ? atmo.ambientOpacity : 0;
    if (atmo.ambientParticles === 'rain') {
      ap.material.size = 0.24;
      ap.material.blending = THREE.NormalBlending;
    } else {
      ap.material.size = 0.0;
      ap.material.blending = THREE.NormalBlending;
    }
    ap.material.needsUpdate = true;

    this.envRig?.applyWeather?.(atmo);
  }

  public setWeather(preset: WeatherPreset): void {
    this.raceConfig = { ...this.raceConfig, weather: preset };
    this.applyWeather(preset);
    this.emitTelemetry(true);
  }

  private rebuildWorld(resetToOpening: boolean): void {
    this.unloadActiveChunk();
    this.particles.points.visible = true;
    this.sparkStreaks.lines.visible = true;
    this.wetSpray.group.visible = true;
    this.ambientParticles.points.visible = true;

    const isTesting = Boolean(this.raceConfig.isTestingGround);
    const trackDef = getTrackById(isTesting ? 'proving_ground' : this.raceConfig.trackId);
    const isProvingTrack = isTesting || trackDef.id === 'proving_ground';
    const activeSessionMode = isProvingTrack ? 'testing' : (this.raceConfig.sessionMode ?? 'race');
    const isTimeTrial = activeSessionMode === 'time_trial';
    const isPracticeOrTest = activeSessionMode === 'practice';
    const isCampaign = typeof this.raceConfig.campaignRoundIndex === 'number' && !isProvingTrack;
    const isSolo = isTimeTrial || isProvingTrack;
    this.trackData = new TrackData(trackDef);

    const weatherPreset: WeatherPreset = this.raceConfig.weather ?? 'golden';
    const initMode = isTesting ? 'testing' : (this.raceConfig.sessionMode ?? 'race');
    this.trackData.initEvolution(weatherPreset, initMode === 'qualifying' || initMode === 'race');
    const hwAniso = this.renderer.capabilities.getMaxAnisotropy();
    const detailLvl = this.getEffectiveDetail(this.settings);
    const maxAniso =
      detailLvl === 'low'
        ? 1
        : detailLvl === 'medium'
        ? Math.min(2, hwAniso)
        : Math.min(4, hwAniso);
    this.envRig = buildCircuitEnvironment(
      this.trackData,
      maxAniso,
      detailLvl,
      weatherPreset
    );
    this.scene.add(this.envRig.group);
    this.applyWeather(weatherPreset);

    const isTwoPlayer = Boolean(this.raceConfig.twoPlayer) && !isSolo;
    const targetP2TeamId = this.raceConfig.p2TeamId ?? 'redbull';
    let targetP2DriverIdx: 0 | 1 = (this.raceConfig.p2DriverIndex ?? 0) as 0 | 1;
    if (targetP2TeamId === this.raceConfig.teamId && targetP2DriverIdx === this.raceConfig.driverIndex) {
      targetP2DriverIdx = (targetP2DriverIdx === 0 ? 1 : 0) as 0 | 1;
    }

    // Cap active grid to 10 teams (20 cars max) out of the 20-team championship pool
    const activeTeamSet = new Set<string>();
    if (this.raceConfig.activeTeamIds && this.raceConfig.activeTeamIds.length > 0) {
      for (const id of this.raceConfig.activeTeamIds) {
        if (activeTeamSet.size < RACE_GRID_TEAMS && F1_TEAMS.some((t) => t.id === id)) {
          activeTeamSet.add(id);
        }
      }
    }
    if (activeTeamSet.size < RACE_GRID_TEAMS) {
      activeTeamSet.add(this.raceConfig.teamId);
    }
    if (isTwoPlayer && activeTeamSet.size < RACE_GRID_TEAMS) {
      activeTeamSet.add(targetP2TeamId);
    }
    for (let t = 0; t < F1_TEAMS.length && activeTeamSet.size < RACE_GRID_TEAMS; t++) {
      activeTeamSet.add(F1_TEAMS[t].id);
    }

    type RosterEntry = { teamIdx: number; driverIdx: 0 | 1; isPlayer: boolean; isPlayer2: boolean };
    const roster: RosterEntry[] = [];
    let playerEntry: RosterEntry | null = null;
    let player2Entry: RosterEntry | null = null;
    for (let t = 0; t < F1_TEAMS.length; t++) {
      const team = F1_TEAMS[t];
      const inGrid = activeTeamSet.has(team.id);
      for (let d = 0; d < 2; d++) {
        const isP = team.id === this.raceConfig.teamId && d === this.raceConfig.driverIndex;
        const isP2 = isTwoPlayer && team.id === targetP2TeamId && d === targetP2DriverIdx;
        if (!inGrid && !isP && !isP2) continue;
        const item: RosterEntry = { teamIdx: t, driverIdx: d as 0 | 1, isPlayer: isP, isPlayer2: isP2 };
        if (isP) playerEntry = item;
        else if (isP2) player2Entry = item;
        else if (!isSolo) roster.push(item);
      }
    }
    if (!playerEntry) {
      playerEntry = { teamIdx: 0, driverIdx: 0, isPlayer: true, isPlayer2: false };
    }
    if (isTwoPlayer && !player2Entry) {
      const fallbackTeamIdx = Math.min(F1_TEAMS.length - 1, (playerEntry.teamIdx + 1) % F1_TEAMS.length);
      player2Entry = { teamIdx: fallbackTeamIdx, driverIdx: 0, isPlayer: false, isPlayer2: true };
    }

    // Mode-specific TOTAL car counts (including player car(s)):
    // - Time Trial: 1 car (solo)
    // - Multiplayer (2P split screen): 4 cars total (P1 + P2 + 2 AI)
    // - Campaign: 20 cars total (player + 19 AI across 10 active teams)
    // - Quick Race: 14–16 cars total (player + 13–15 AI)
    // - Practice / Test Session: 5–6 cars total (player + 4–5 AI)
    const quickRaceTotal =
      QUICK_RACE_MIN_CARS +
      Math.floor(Math.random() * (QUICK_RACE_MAX_CARS - QUICK_RACE_MIN_CARS + 1));
    const targetOpponents = isSolo
      ? 0
      : isTwoPlayer
        ? Math.max(0, MULTIPLAYER_GRID_CARS - 2)
        : isPracticeOrTest
          ? (Math.random() < 0.5 ? 4 : 5)
          : isCampaign
            ? CAMPAIGN_GRID_CARS - 1
            : quickRaceTotal - 1;

    if ((isPracticeOrTest || isTwoPlayer) && roster.length > targetOpponents) {
      for (let i = roster.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = roster[i];
        roster[i] = roster[j];
        roster[j] = tmp;
      }
      roster.length = targetOpponents;
    } else if (!isSolo && roster.length > targetOpponents) {
      roster.length = targetOpponents;
    }

    if (isSolo) {
      roster.push(playerEntry);
    } else if (
      this.raceConfig.customGridOrder &&
      this.raceConfig.customGridOrder.length > 0 &&
      activeSessionMode === 'race'
    ) {
      const orderMap = new Map<string, number>();
      this.raceConfig.customGridOrder.forEach((id, idx) => orderMap.set(id, idx));
      const allEntries = [...roster, playerEntry, ...(isTwoPlayer && player2Entry ? [player2Entry] : [])];
      allEntries.sort((a, b) => {
        const idA = `${F1_TEAMS[a.teamIdx].id}-${F1_TEAMS[a.teamIdx].drivers[a.driverIdx].code}`;
        const idB = `${F1_TEAMS[b.teamIdx].id}-${F1_TEAMS[b.teamIdx].drivers[b.driverIdx].code}`;
        const idxA = orderMap.has(idA) ? orderMap.get(idA)! : 999;
        const idxB = orderMap.has(idB) ? orderMap.get(idB)! : 999;
        return idxA - idxB;
      });
      roster.length = 0;
      roster.push(...allEntries);
    } else if (isPracticeOrTest) {
      // Put player first at index 0, staggered opponents follow at irregular intervals around the track
      roster.unshift(playerEntry);
    } else {
      const targetSlot =
        this.raceConfig.gridStart === 'front'
          ? 0
          : this.raceConfig.gridStart === 'mid'
          ? Math.floor(roster.length / 2)
          : isTwoPlayer
          ? Math.max(0, roster.length - 1)
          : roster.length;
      roster.splice(targetSlot, 0, playerEntry);
      if (isTwoPlayer && player2Entry) {
        roster.splice(Math.min(roster.length, targetSlot + 1), 0, player2Entry);
      }
    }

    const startFuelKg =
      this.raceConfig.laps === 0 || isTesting
        ? 10
        : Math.min(105, 8 + this.raceConfig.laps * 2.2);

    // Precompute irregular/staggered start intervals for Practice / Test sessions
    let cumulativeStaggerS = 0.04;

    roster.forEach((entry, gridIdx) => {
      const isHuman = entry.isPlayer || entry.isPlayer2;
      const team = entry.isPlayer
        ? resolveTeamInfo(F1_TEAMS[entry.teamIdx].id, this.raceConfig.customLivery)
        : entry.isPlayer2
        ? resolveTeamInfo(F1_TEAMS[entry.teamIdx].id, this.raceConfig.p2CustomLivery)
        : F1_TEAMS[entry.teamIdx];
      const driver = team.drivers[entry.driverIdx];
      const tire: TireCompound = entry.isPlayer
        ? this.raceConfig.startTire
        : entry.isPlayer2
        ? (this.raceConfig.p2StartTire ?? 'medium')
        : gridIdx < 8
        ? 'soft'
        : gridIdx < 16
        ? 'medium'
        : 'hard';

      const isQuali = activeSessionMode === 'qualifying';
      let gs: number;
      let lat: number;
      let x: number;
      let y: number;
      let z: number;
      let yaw: number;
      if (isTimeTrial) {
        gs = 0.005;
        this.trackData.sampleAtS(gs, _sampleTmp);
        lat = 0;
        x = _sampleTmp.x;
        z = _sampleTmp.z;
        y = this.trackData.getSurfaceHeightAt(gs, lat);
        yaw = Math.atan2(_sampleTmp.tx, _sampleTmp.tz);
      } else if (isPracticeOrTest) {
        if (entry.isPlayer) {
          gs = 0.005;
          lat = 0;
        } else {
          cumulativeStaggerS += 0.09 + Math.random() * 0.14;
          gs = this.trackData.wrapS(cumulativeStaggerS);
          lat = (Math.random() - 0.5) * 3.8;
        }
        this.trackData.sampleAtS(gs, _sampleTmp);
        x = _sampleTmp.x + _sampleTmp.nx * lat;
        z = _sampleTmp.z + _sampleTmp.nz * lat;
        y = this.trackData.getSurfaceHeightAt(gs, lat);
        yaw = Math.atan2(_sampleTmp.tx, _sampleTmp.tz);
      } else if (isQuali) {
        gs = this.trackData.wrapS(0.992 - (gridIdx * 0.56) / Math.max(1, roster.length));
        this.trackData.sampleAtS(gs, _sampleTmp);
        lat = gridIdx % 2 === 0 ? -2.0 : 2.0;
        x = _sampleTmp.x + _sampleTmp.nx * lat;
        z = _sampleTmp.z + _sampleTmp.nz * lat;
        y = this.trackData.getSurfaceHeightAt(gs, lat);
        yaw = Math.atan2(_sampleTmp.tx, _sampleTmp.tz);
      } else {
        const slot = this.trackData.getGridSlotPose(gridIdx, _sampleTmp);
        gs = slot.s;
        lat = slot.lateral;
        x = slot.x;
        y = slot.y;
        z = slot.z;
        yaw = slot.yaw;
      }

      const rig = buildF1Car(
        team,
        driver,
        tire,
        this.sharedAssets,
        isHuman,
        // Disable real-time shadows on ALL cars (blob-shadow quads handle contact grounding)
        false,
        isHuman ? 'hero' : 'ai',
        false,
        false
      );

      rig.root.position.set(x, y, z);
      rig.root.rotation.y = yaw;
      const ghostModeActive =
        !(this.raceConfig.carCollisions ?? true) &&
        (this.raceConfig.sessionMode ?? 'race') !== 'time_trial';
      rig.setGhostTransparency(ghostModeActive && !isHuman, 0.24);
      this.carGroup.add(rig.root);
      this.carRigs.push(rig);

      this.prevCarPoses.push({ x, y, z, yaw, pitch: 0, roll: 0 });
      this.renderCarPoses.push({ x, y, z, yaw, pitch: 0, roll: 0 });

      this.carStates.push({
        id: `${team.id}-${driver.code}`,
        team,
        driver,
        isPlayer: entry.isPlayer,
        isPlayer2: entry.isPlayer2,
        playerNum: entry.isPlayer ? 1 : entry.isPlayer2 ? 2 : undefined,
        index: gridIdx,
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        airborne: false,
        tunnelArcVel: 0,
        yaw,
        angularVel: 0,
        speed: 0,
        measuredSpeedMs: 0,
        odometerMeters: 0,
        pitch: 0,
        roll: 0,
        wheelSpin: 0,
        s: gs,
        prevS: gs,
        lateral: lat,
        surface: 'asphalt',
        trackIdx: this.trackData.sampleIndex(gs),
        steerRaw: 0,
        steerAngle: 0,
        throttleRaw: 0,
        brakeRaw: 0,
        throttleActual: 0,
        brakeActual: 0,
        gear: 1,
        rpm: IDLE_RPM,
        shiftCooldown: 0,
        ersCharge: 1.0,
        ersActive: false,
        drsRequested: false,
        drsZone: false,
        drsAvailable: isTesting,
        drsActive: false,
        aeroState: 'laminar',
        slipstreamFactor: 0,
        turbulenceFactor: 0,
        buffetPhase: gridIdx * 1.1,
        slipMag: 0,
        tire,
        tireWear: 1.0,
        tireTemp: TIRE_SPECS[tire].optimalTemp,
        fuelKg: startFuelKg,
        inPitLane: false,
        pitLimiter: false,
        pitRequested: false,
        pitNextTire: tire === 'soft' ? 'medium' : 'hard',
        pitStopped: false,
        pitTimer: 0,
        pitStopCount: 0,
        mandatoryStopDone: false,
        lap: 1,
        totalProgress: gs - 1,
        currentLapTime: 0,
        lastLapTime: 0,
        bestLapTime: 0,
        sector: 3,
        penaltySec: 0,
        trackWarnings: 0,
        offTrackTimer: 0,
        pitSpeedPenalized: false,
        wrongWay: false,
        wrongWayTimer: 0,
        stewardPoints: 0,
        driveThroughPending: false,
        disqualified: false,
        dsqReason: undefined,
        finished: false,
        finishTime: 0,
        jumpStart: false,
        lastDrsGapCheckSec: 0,
        drsEligibleForZone: isTesting,
        downforceKg: 0,
        gravityLoadKg: Math.round((798 + startFuelKg)),
        invertedAngleDeg: 0,
        detachedFromCeiling: false,
        aiSkill: 0,
        aiTargetOffset: lat,
        aiLaneTimer: Math.random(),
        aiMistakeOffset: 0,
        checkpointMask: 0,
      });
    });

    this.raceElapsed = 0;
    this.accumulator = 0;
    this.impactShake = 0;
    this.wallScrapeLevel = 0;
    this.brakeLockActive = false;
    this.boostPadActive = false;
    this.headSurge = 0;
    this.camRoll = 0;
    this.lastGear = 1;
    this.impactShakeP2 = 0;
    this.headSurgeP2 = 0;
    this.camRollP2 = 0;
    this.lastGearP2 = 1;
    this.drsEnabledByRace = true;
    this.latestWorkerResult = null;
    this.prevTrackWarnings = 0;
    this.prevPenaltySec = 0;
    this.prevPitStops = 0;
    this.prevBrakesFailed = false;
    this.prevJumpStart = false;
    this.prevTrackWarningsP2 = 0;
    this.prevPenaltySecP2 = 0;
    this.prevPitStopsP2 = 0;
    this.prevJumpStartP2 = false;
    this.lightsOutAtMs = null;
    this.startReactionMs = null;
    this.startReactionLabel = null;
    this.redFlagTimer = 0;
    this.redFlagReason = null;
    this.blackFlagTimer = 0;
    this.blackFlagBanner = null;
    this.sideMirrorBoundRigIdx = -1;
    this.notice = null;

    if (resetToOpening) {
      this.phase = 'opening';
    }
    this.carLod.reset();
    this.lapHistory = [];
    this.trackEvolutionTick = 0;
    this.lastGhostDeltaMs = null;
    if (isTimeTrial && this.ghostSystem) {
      const p = this.getPlayerCar();
      if (p) {
        this.ghostSystem.loadForTrack(this.trackData.def.id);
        this.ghostSystem.attachGhostMesh(this.scene, p.team, p.driver, p.tire, this.sharedAssets);
      }
    } else if (this.ghostSystem) {
      this.ghostSystem.detachGhostMesh(this.scene);
    }
    if (isTesting && this.labDamage) {
      const pIdx = this.getPlayerIndex();
      this.labDamage.reset(pIdx >= 0 ? this.carRigs[pIdx] : null);
    }
    this.weatherState = createWeatherState(this.raceConfig.weather ?? 'golden');
    this.lastGhostActive =
      !(this.raceConfig.carCollisions ?? true) &&
      (this.raceConfig.sessionMode ?? 'race') !== 'time_trial';
    this.syncPhysicsWorkerInit();
  }

  public setListeningForKey(active: boolean): void {
    this.isListeningForKey = active;
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.clearHeldInputs();
    }
  }

  public updateSettings(next: ControlSettings): void {
    const prevShadows = this.getEffectiveShadows(this.settings);
    const prevRefl = this.getEffectiveReflections(this.settings);
    const prevDetail = this.getEffectiveDetail(this.settings);
    const prevScale = this.settings.resolutionScale ?? VISUAL_PRESET_DEFAULTS[this.settings.quality].resolutionScale;
    const prevPostFx = Boolean(this.settings.postFx);
    const prevRainFx = this.getEffectiveRainEffects(this.settings);

    const nextShadows = this.getEffectiveShadows(next);
    const nextRefl = this.getEffectiveReflections(next);
    const nextDetail = this.getEffectiveDetail(next);
    const nextScale = next.resolutionScale ?? VISUAL_PRESET_DEFAULTS[next.quality].resolutionScale;
    const nextPostFx = Boolean(next.postFx);
    const nextRainFx = this.getEffectiveRainEffects(next);

    const qualityChanged = next.quality !== this.settings.quality;
    const shadowsChanged = nextShadows !== prevShadows;
    const reflChanged = nextRefl !== prevRefl;
    const detailChanged = nextDetail !== prevDetail;
    const scaleChanged = Math.abs(nextScale - prevScale) > 0.005;
    const postFxChanged = nextPostFx !== prevPostFx;
    const rainFxChanged = nextRainFx !== prevRainFx;

    this.settings = next;
    this.physicsWorker?.postMessage({ type: 'settings', settings: next } satisfies PhysicsWorkerCommand);
    this.audio.setVolume(next.masterVolume, next.muted);
    if (this.phase !== 'testing') {
      this.cameraMode = next.defaultCamera;
    }

    // Live zero-rebuild updates: Gamma, Brightness/Exposure, Reflections intensity, Rain particles
    this.renderer.toneMappingExposure = this.getEffectiveExposure();
    if (reflChanged) {
      this.scene.environmentIntensity = this.getEffectiveEnvIntensity();
    }
    if (rainFxChanged) {
      this.ambientParticles.points.visible =
        nextRainFx && this.atmosphere.ambientParticles === 'rain' && this.atmosphere.ambientCount > 0;
    }

    if (qualityChanged || scaleChanged || postFxChanged) {
      this.adaptiveDpr = 1;
      this.renderer.setPixelRatio(1);
    }

    if (qualityChanged || shadowsChanged) {
      this.renderer.shadowMap.enabled = false;
      this.dirLight.castShadow = false;
    }

    if (qualityChanged || shadowsChanged || detailChanged) {
      if (this.activeChunk === 'HOME' || this.activeChunk === 'GARAGE') {
        this.buildShowroomChunk(this.activeChunk);
      } else if (this.activeChunk === 'RACE_MODE' || this.activeChunk === 'TEST_TRACK') {
        this.rebuildWorld(false);
      }
    }
  }

  public updateRaceConfig(next: RaceConfig): void {
    const liveryChanged =
      JSON.stringify(next.customLivery ?? null) !==
        JSON.stringify(this.raceConfig.customLivery ?? null) ||
      JSON.stringify(next.p2CustomLivery ?? null) !==
        JSON.stringify(this.raceConfig.p2CustomLivery ?? null);
    const weatherChanged =
      (next.weather ?? 'golden') !== (this.raceConfig.weather ?? 'golden');

    const needsRebuild =
      liveryChanged ||
      next.trackId !== this.raceConfig.trackId ||
      next.teamId !== this.raceConfig.teamId ||
      next.driverIndex !== this.raceConfig.driverIndex ||
      next.gridStart !== this.raceConfig.gridStart ||
      next.startTire !== this.raceConfig.startTire ||
      next.laps !== this.raceConfig.laps ||
      Boolean(next.twoPlayer) !== Boolean(this.raceConfig.twoPlayer) ||
      next.p2TeamId !== this.raceConfig.p2TeamId ||
      next.p2DriverIndex !== this.raceConfig.p2DriverIndex ||
      next.p2StartTire !== this.raceConfig.p2StartTire ||
      Boolean(next.isTestingGround) !== Boolean(this.raceConfig.isTestingGround);

    this.raceConfig = next;
    const ghostActive =
      !(next.carCollisions ?? true) && (next.sessionMode ?? 'race') !== 'time_trial';
    if (ghostActive !== this.lastGhostActive) {
      this.lastGhostActive = ghostActive;
      for (let g = 0; g < this.carStates.length; g++) {
        const cs = this.carStates[g];
        this.carRigs[g]?.setGhostTransparency(ghostActive && !cs.isPlayer && !cs.isPlayer2, 0.24);
      }
    }
    if (needsRebuild) {
      if (this.activeChunk === 'HOME' || this.activeChunk === 'GARAGE') {
        this.buildShowroomChunk(this.activeChunk, true);
        this.emitTelemetry(true);
      } else if (this.phase === 'paused') {
        this.rebuildWorld(false);
      }
    } else if (weatherChanged && (this.activeChunk === 'RACE_MODE' || this.activeChunk === 'TEST_TRACK')) {
      this.applyWeather(next.weather ?? 'golden');
      this.emitTelemetry(true);
    } else if (this.activeChunk === 'RACE_MODE' || this.activeChunk === 'TEST_TRACK') {
      this.physicsWorker?.postMessage({ type: 'config', raceConfig: next } satisfies PhysicsWorkerCommand);
    }
  }

  public async startRace(): Promise<void> {
    this.audio.unlock();
    this.clearHeldInputs();
    if (this.ghostSystem) {
      this.ghostSystem.dispose(this.scene);
      this.ghostSystem = null;
    }
    this.labDamage = null;
    const sessionMode = this.raceConfig.sessionMode ?? 'race';
    this.raceConfig = { ...this.raceConfig, isTestingGround: false, sessionMode };

    this.isLoading = true;
    this.emitLoading(true, 25, 'Loading...');
    await this.yieldForPaint();
    if (this.disposed) return;

    this.activeChunk = 'RACE_MODE';
    this.rebuildWorld(false);
    this.cameraMode = this.settings.defaultCamera;
    this.cameraModeP2 = this.settings.defaultCamera;

    this.emitLoading(true, 76, 'Syncing...');
    await this.yieldForPaint();
    if (this.disposed) return;

    if (sessionMode === 'qualifying' || sessionMode === 'practice') {
      // Rolling green-flag start for Practice & Qualifying sessions
      this.phase = 'racing';
      this.countdownLights = -1;
      this.setStartLights(-1);
      this.audio.playLightBeep(true);
      this.pushNotice(
        sessionMode === 'qualifying' ? 'QUALIFYING LIVE' : 'PRACTICE SESSION LIVE',
        sessionMode === 'qualifying'
          ? 'Set your fastest lap to claim Pole Position'
          : 'Open laps with full DRS to learn the track',
        'info',
        3.5
      );
    } else {
      this.phase = 'countdown';
      this.countdownTimer = 0;
      this.countdownLights = 0;
      this.countdownHoldDuration = 1.15 + Math.random() * 1.45;
      this.setStartLights(0);
    }
    this.snapCameraToPlayer();
    this.beginOpeningCameraSweep();
    await this.finalizeChunkRenderReadiness('Syncing...');
    if (this.disposed) return;
    this.isLoading = false;
    this.emitTelemetry(true);
    this.emitLoading(false, 100, 'Ready');
  }

  public finishSessionEarly(): void {
    if (this.phase === 'opening' || this.phase === 'finished') return;
    if ((this.raceConfig.sessionMode ?? 'race') === 'qualifying') {
      this.populateMissingQualifyingTimes();
    }
    this.enterResultsChunk(
      this.raceConfig.sessionMode === 'qualifying' ? 'QUALIFYING COMPLETE' : 'SESSION COMPLETE',
      'Final classification ready'
    );
  }

  private populateMissingQualifyingTimes(): void {
    const refLap = Math.max(48, this.trackData.def.bestLapRef || 82);
    const diffMul =
      this.raceConfig.aiDifficulty === 'legend'
        ? 0.965
        : this.raceConfig.aiDifficulty === 'pro'
        ? 0.995
        : this.raceConfig.aiDifficulty === 'club'
        ? 1.03
        : 1.065;
    for (const c of this.carStates) {
      if (c.bestLapTime > 0 || c.isPlayer || c.isPlayer2) continue;
      const carPerf =
        1.0 /
        (0.28 * c.team.enginePower +
          0.32 * c.team.aeroGrip +
          0.2 * c.team.mechanicalGrip +
          0.2 * c.team.dragEfficiency);
      const driverVar = 1 - c.driver.skillOffset * 0.48 + (Math.random() - 0.5) * 0.012;
      c.bestLapTime = refLap * diffMul * carPerf * driverVar;
    }
  }

  public async startTimeTrial(): Promise<void> {
    this.audio.unlock();
    this.clearHeldInputs();
    this.labDamage = null;
    if (!this.ghostSystem) {
      const { GhostCarSystem } = await import('./ghostSystem');
      this.ghostSystem = new GhostCarSystem();
    }
    this.lastGhostDeltaMs = null;
    this.bestSectorSplitsMs = [null, null, null];
    this.lastSectorSplitsMs = [null, null, null];
    this.raceConfig = {
      ...this.raceConfig,
      isTestingGround: false,
      twoPlayer: false,
      sessionMode: 'time_trial',
      laps: 0,
      fiaRules: this.raceConfig.fiaRules,
    };
    this.isLoading = true;
    this.emitLoading(true, 25, 'Loading...');
    await this.yieldForPaint();
    if (this.disposed) return;

    this.activeChunk = 'RACE_MODE';
    this.rebuildWorld(false);
    this.cameraMode = this.settings.defaultCamera;
    this.phase = 'racing';
    this.countdownLights = -1;
    this.setStartLights(-1);
    this.audio.playLightBeep(true);
    this.snapCameraToPlayer();
    this.beginOpeningCameraSweep();
    await this.finalizeChunkRenderReadiness('Syncing...');
    if (this.disposed) return;
    this.isLoading = false;
    const hasGhost = this.ghostSystem.hasGhost();
    this.pushNotice(
      'TIME TRIAL LIVE',
      hasGhost
        ? `Chase your best ghost (${formatLapMs(this.ghostSystem.getBestLapMs())}) · Backspace to restart`
        : 'Set a clean lap to record your best ghost · Backspace to restart',
      'info',
      3.8
    );
    this.emitTelemetry(true);
    this.emitLoading(false, 100, 'Ready');
  }

  public resetTimeTrialLap(): void {
    if (this.raceConfig.sessionMode !== 'time_trial') return;
    if (this.phase !== 'racing' && this.phase !== 'paused') return;
    const p = this.getPlayerCar();
    if (!p) return;
    this.clearHeldInputs();
    const startS = 0.0;
    this.trackData.sampleAtS(startS, _sampleTmp);
    const yaw = Math.atan2(_sampleTmp.tx, _sampleTmp.tz);
    p.s = startS;
    p.prevS = startS;
    p.lateral = 0;
    p.x = _sampleTmp.x;
    p.y = this.trackData.getSurfaceHeightAt(startS, 0);
    p.z = _sampleTmp.z;
    p.yaw = yaw;
    p.roll = 0;
    p.pitch = 0;
    p.vy = 0;
    p.vx = 0;
    p.vz = 0;
    p.speed = 0;
    p.measuredSpeedMs = 0;
    p._speedWinDist = 0;
    p._speedWinTime = 0;
    p._frontTireX = undefined;
    p._frontTireY = undefined;
    p._frontTireZ = undefined;
    p.angularVel = 0;
    p.gear = 1;
    p.rpm = IDLE_RPM;
    p.throttleActual = 0;
    p.brakeActual = 0;
    p.steerAngle = 0;
    p.steerRaw = 0;
    p.currentLapTime = 0;
    p.s1TimeMs = 0;
    p.s2TimeMs = 0;
    p.sector = 1;
    p.checkpointMask = 0;
    p.penaltySec = 0;
    p.trackWarnings = 0;
    p.drsActive = false;
    p.drsOpenFrac = 0;
    p.ersCharge = 1;
    p.tireWear = 1;
    p.brakeHealth = 1;
    p.brakesFailed = false;
    this.prevBrakesFailed = false;
    p.airborne = false;
    this.lastGhostDeltaMs = null;
    this.lastSectorSplitsMs = [null, null, null];
    this.ghostSystem?.resetRecording();
    this.physicsWorker?.postMessage({
      type: 'setCarPose',
      carId: p.id,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw,
      s: startS,
      lateral: 0,
      speedMs: 0,
      gear: 1,
      resetLapTimers: true,
    } satisfies PhysicsWorkerCommand);
    this.camYaw = yaw;
    this.phase = 'racing';
    this.snapCameraToPlayer();
    this.pushNotice('LAP RESET', 'Timer & ghost reset to start line', 'info', 1.6);
    this.emitTelemetry(true);
  }

  public async startTestingGround(): Promise<void> {
    this.audio.unlock();
    this.clearHeldInputs();
    if (this.ghostSystem) {
      this.ghostSystem.dispose(this.scene);
      this.ghostSystem = null;
    }
    if (!this.labDamage) {
      const { LabDamageSystem } = await import('./labDamage');
      this.labDamage = new LabDamageSystem();
    }
    this.raceConfig = {
      ...this.raceConfig,
      trackId: 'proving_ground',
      isTestingGround: true,
      sessionMode: 'testing',
      laps: 0,
      fiaRules: false,
    };
    this.isLoading = true;
    this.emitLoading(true, 28, 'Loading...');
    await this.yieldForPaint();
    if (this.disposed) return;

    this.activeChunk = 'TEST_TRACK';
    this.rebuildWorld(false);
    this.phase = 'testing';
    this.countdownLights = -1;
    this.setStartLights(-1);
    this.cameraMode = 'showroom';
    this.freeCamActive = false;
    this.showroomAngle = 0.72;
    this.snapCameraToPlayer();
    await this.finalizeChunkRenderReadiness('Syncing...');
    if (this.disposed) return;
    this.isLoading = false;
    this.pushNotice(
      'TEST TRACK LIVE',
      'Open flat circuit with visual damage and full DRS',
      'info',
      4.5
    );
    this.emitTelemetry(true);
    this.emitLoading(false, 100, 'Ready');
  }

  public repairLabCar(): void {
    if (!this.labDamage) return;
    const pIdx = this.getPlayerIndex();
    this.labDamage.reset(pIdx >= 0 ? this.carRigs[pIdx] : null);
    this.pushNotice('CAR REPAIRED', 'Front wing, endplates & nose restored', 'success', 2.0);
    this.emitTelemetry(true);
  }

  public teleportToHighSpeedTest(): void {
    const p = this.getPlayerCar();
    if (!p) return;
    const launchS = 0.58;
    this.trackData.sampleAtS(launchS, _sampleTmp);
    const yaw = Math.atan2(_sampleTmp.tx, _sampleTmp.tz);
    p.s = launchS;
    p.prevS = launchS;
    p.lateral = 0;
    p.x = _sampleTmp.x;
    p.y = this.trackData.getSurfaceHeightAt(launchS, 0);
    p.z = _sampleTmp.z;
    p.yaw = yaw;
    p.roll = 0;
    p.pitch = 0;
    p.vy = 0;
    p.airborne = false;
    p.tunnelArcVel = 0;
    p.inTunnel = false;
    p.tunnelArc = undefined;
    p.detachedFromCeiling = false;
    p.fallOffset = 0;
    p.angularVel = 0;
    p.pitLimiter = false;
    p.speed = 82; // ~295.2 km/h straight-line aero launch
    p.measuredSpeedMs = 82;
    p._speedWinDist = 0;
    p._speedWinTime = 0;
    p._frontTireX = undefined;
    p._frontTireY = undefined;
    p._frontTireZ = undefined;
    p.vx = Math.sin(yaw) * 82;
    p.vz = Math.cos(yaw) * 82;
    p.gear = getGearForSpeedMs(82);
    p.rpm = getRpmForSpeedAndGear(82, p.gear);
    this.physicsWorker?.postMessage({
      type: 'setCarPose',
      carId: p.id,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw,
      s: launchS,
      lateral: 0,
      speedMs: 82,
      gear: p.gear,
    } satisfies PhysicsWorkerCommand);
    this.camYaw = yaw;
    this.pushNotice(
      'HIGH-SPEED LAUNCH (295 KM/H)',
      'Test peak downforce, braking stability, and kerb response!',
      'success',
      3.5
    );
    this.emitTelemetry(true);
  }

  public async returnToOpening(): Promise<void> {
    this.clearHeldInputs();
    if (this.ghostSystem) {
      this.ghostSystem.dispose(this.scene);
      this.ghostSystem = null;
    }
    this.labDamage = null;
    this.lapHistory = [];
    this.lastGhostDeltaMs = null;
    this.bestSectorSplitsMs = [null, null, null];
    this.lastSectorSplitsMs = [null, null, null];
    this.freeCamActive = false;
    this.phase = 'opening';
    this.raceConfig = { ...this.raceConfig, isTestingGround: false };
    this.camera.up.set(0, 1, 0);
    this.isLoading = true;
    this.emitLoading(true, 35, 'Loading...');
    await this.yieldForPaint();
    if (this.disposed) return;
    this.buildShowroomChunk('HOME');
    await this.finalizeChunkRenderReadiness('Syncing...');
    if (this.disposed) return;
    this.isLoading = false;
    this.emitTelemetry(true);
    this.emitLoading(false, 100, 'Ready');
  }

  public setTouchInput(
    partial: Partial<
      Pick<
        PlayerInputState,
        'throttleHeld' | 'brakeHeld' | 'reverseHeld' | 'leftHeld' | 'rightHeld' | 'ersHeld' | 'lookBackHeld'
      >
    > & { toggleDrs?: boolean }
  ): void {
    this.audio.unlock();
    if (partial.throttleHeld !== undefined) this.input.throttleHeld = partial.throttleHeld;
    if (partial.brakeHeld !== undefined) {
      this.input.brakeHeld = partial.brakeHeld;
    }
    if (partial.reverseHeld !== undefined) this.input.reverseHeld = partial.reverseHeld;
    if (partial.leftHeld !== undefined) this.input.leftHeld = partial.leftHeld;
    if (partial.rightHeld !== undefined) this.input.rightHeld = partial.rightHeld;
    if (partial.ersHeld !== undefined) this.input.ersHeld = partial.ersHeld;
    if (partial.lookBackHeld !== undefined) this.input.lookBackHeld = partial.lookBackHeld;
    if (partial.toggleDrs && (this.phase === 'racing' || this.phase === 'testing')) {
      this.input.drsHeld = !this.input.drsHeld;
      this.pushNotice(
        this.input.drsHeld ? 'REAR WING OPEN (DRS)' : 'REAR WING CLOSED',
        this.input.drsHeld ? 'More top speed on straights' : 'More grip through corners',
        this.input.drsHeld ? 'success' : 'info',
        1.1
      );
    }
  }

  public togglePause(): void {
    if (this.phase === 'racing' || this.phase === 'testing') {
      this.clearHeldInputs();
      this.phase = 'paused';
      this.emitTelemetry(true);
    } else if (this.phase === 'paused') {
      this.phase = this.raceConfig.isTestingGround ? 'testing' : 'racing';
      this.lastTime = performance.now();
      this.emitTelemetry(true);
    }
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.freeCamActive) {
      this.freeCamActive = false;
      this.freeCamDragging = false;
    }
    this.cameraMode = mode;
    const playerIdx = this.getPlayerIndex();
    if (playerIdx >= 0) {
      this.camYaw = this.renderCarPoses[playerIdx].yaw;
    }
    this.emitTelemetry(true);
  }

  public toggleFreeCam(): void {
    if (this.phase !== 'testing') return;
    this.freeCamActive = !this.freeCamActive;
    this.clearHeldInputs();
    if (this.freeCamActive) {
      const pIdx = this.getPlayerIndex();
      if (pIdx >= 0) {
        const pose = this.renderCarPoses[pIdx];
        const angle = pose.yaw + 0.62;
        this.freeCamPos.set(
          pose.x + Math.sin(angle) * 4.4,
          pose.y + 1.42,
          pose.z + Math.cos(angle) * 4.4
        );
        const dx = pose.x - this.freeCamPos.x;
        const dy = pose.y + 0.62 - this.freeCamPos.y;
        const dz = pose.z - this.freeCamPos.z;
        const horiz = Math.max(0.001, Math.hypot(dx, dz));
        this.freeCamYaw = Math.atan2(-dx, -dz);
        this.freeCamPitch = Math.atan2(dy, horiz);
      }
      this.pushNotice(
        'FREE CAM ACTIVE',
        'WASD move · Q/E height · Drag mouse look · Scroll speed · G exit',
        'info',
        3.6
      );
    } else {
      this.pushNotice('FREE CAM OFF', 'Returned to car controls', 'info', 1.6);
    }
    this.emitTelemetry(true);
  }

  public cycleCamera(): void {
    const order: CameraMode[] =
      this.phase === 'testing'
        ? ['showroom', 'tpp_near', 'tpp_far', 'halo', 'fpp']
        : ['halo', 'fpp', 'tpp_near', 'tpp_far'];
    const idx = (order.indexOf(this.cameraMode) + 1) % order.length;
    this.setCameraMode(order[idx]);
  }

  public setCameraModeP2(mode: CameraMode): void {
    this.cameraModeP2 = mode;
    const p2Idx = this.getPlayer2Index();
    if (p2Idx >= 0) {
      this.camYawP2 = this.renderCarPoses[p2Idx].yaw;
    }
    this.emitTelemetry(true);
  }

  public cycleCameraP2(): void {
    const order: CameraMode[] = ['halo', 'fpp', 'tpp_near', 'tpp_far'];
    const idx = (order.indexOf(this.cameraModeP2) + 1) % order.length;
    this.setCameraModeP2(order[idx]);
  }

  public setNextPitTire(compound: TireCompound): void {
    const p = this.getPlayerCar();
    if (p) {
      p.pitNextTire = compound;
      this.physicsWorker?.postMessage({
        type: 'setPitState',
        carId: p.id,
        pitNextTire: compound,
      } satisfies PhysicsWorkerCommand);
      this.pushNotice('P1 Pit Crew Ready', `Next stop: ${TIRE_SPECS[compound].label}`, 'info', 2.4);
      this.emitTelemetry(true);
    }
  }

  public setNextPitTireP2(compound: TireCompound): void {
    const p = this.getPlayer2Car();
    if (p) {
      p.pitNextTire = compound;
      this.physicsWorker?.postMessage({
        type: 'setPitState',
        carId: p.id,
        pitNextTire: compound,
      } satisfies PhysicsWorkerCommand);
      this.pushNotice('P2 Pit Crew Ready', `Next stop: ${TIRE_SPECS[compound].label}`, 'info', 2.4);
      this.emitTelemetry(true);
    }
  }

  public togglePitLimiter(): void {
    const p = this.getPlayerCar();
    if (!p) return;
    p.pitLimiter = !p.pitLimiter;
    if (p.pitLimiter) {
      p.pitRequested = true;
      this.pushNotice(
        'Pit Limiter Active (80 km/h)',
        `Box this lap for ${TIRE_SPECS[p.pitNextTire].label}`,
        'warning',
        3.2
      );
    } else {
      if (!p.inPitLane) p.pitRequested = false;
      this.pushNotice('Pit Limiter Off', 'Full power restored', 'info', 2.0);
    }
    this.physicsWorker?.postMessage({
      type: 'setPitState',
      carId: p.id,
      pitLimiter: p.pitLimiter,
      pitRequested: p.pitRequested,
    } satisfies PhysicsWorkerCommand);
    this.emitTelemetry(true);
  }

  public togglePitLimiterP2(): void {
    const p = this.getPlayer2Car();
    if (!p) return;
    p.pitLimiter = !p.pitLimiter;
    if (p.pitLimiter) {
      p.pitRequested = true;
      this.pushNotice(
        'P2 Pit Limiter (80 km/h)',
        `Box this lap for ${TIRE_SPECS[p.pitNextTire].label}`,
        'warning',
        3.0
      );
    } else {
      if (!p.inPitLane) p.pitRequested = false;
    }
    this.physicsWorker?.postMessage({
      type: 'setPitState',
      carId: p.id,
      pitLimiter: p.pitLimiter,
      pitRequested: p.pitRequested,
    } satisfies PhysicsWorkerCommand);
    this.emitTelemetry(true);
  }

  public requestPitEntry(playerNum: 1 | 2 = 1): void {
    const car = playerNum === 2 ? this.getPlayer2Car() : this.getPlayerCar();
    if (!car) return;
    if (car.inPitLane) {
      car.pitLimiter = true;
      car.pitRequested = true;
      this.pushNotice(
        `P${playerNum} IN PIT LANE`,
        `80 km/h limiter active · ${TIRE_SPECS[car.pitNextTire].label}`,
        'warning',
        2.6
      );
    } else {
      car.pitRequested = !car.pitRequested;
      const distM = Math.round(
        forwardWrapDist(car.s, this.trackData.def.pitLaneStartS) * this.trackData.totalLength
      );
      if (car.pitRequested) {
        this.pushNotice(
          `P${playerNum} BOX THIS LAP`,
          `Pit entry in ${distM}m · 80 km/h limiter auto-engages on entry`,
          'warning',
          3.4
        );
      } else {
        this.pushNotice(`P${playerNum} STAY OUT`, 'Pit entry call cancelled', 'info', 2.2);
      }
    }
    this.physicsWorker?.postMessage({
      type: 'setPitState',
      carId: car.id,
      pitLimiter: car.pitLimiter,
      pitRequested: car.pitRequested,
    } satisfies PhysicsWorkerCommand);
    this.emitTelemetry(true);
  }

  private getPlayerIndex(): number {
    return this.carStates.findIndex((c) => c.isPlayer);
  }

  private getPlayerCar(): CarState | undefined {
    return this.carStates.find((c) => c.isPlayer);
  }

  private getPlayer2Index(): number {
    return this.carStates.findIndex((c) => Boolean(c.isPlayer2));
  }

  private getPlayer2Car(): CarState | undefined {
    return this.carStates.find((c) => Boolean(c.isPlayer2));
  }

  private pushNotice(title: string, detail: string, tone: NoticeMessage['tone'], duration = 3.2): void {
    this.notice = {
      id: this.noticeSeq++,
      title,
      detail,
      tone,
      expiresAt: performance.now() + duration * 1000,
    };
  }

  private setStartLights(count: number): void {
    if (!this.envRig) return;
    for (let i = 0; i < 5; i++) {
      if (count === -1) {
        this.envRig.startLights[i].color.setHex(0x162e1e);
      } else if (i < count) {
        this.envRig.startLights[i].color.setHex(0xff1414);
      } else {
        this.envRig.startLights[i].color.setHex(0x260c0c);
      }
    }
  }

  private isBoundAnywhere(code: string): boolean {
    const kb = this.settings.keyBindings;
    if (Object.values(kb).includes(code)) return true;
    if (this.raceConfig.twoPlayer && this.phase !== 'testing') {
      const kb2 = this.settings.keyBindingsP2 ?? DEFAULT_KEYBINDINGS_P2;
      if (Object.values(kb2).includes(code)) return true;
    }
    return false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.isListeningForKey || this.modalOpen) return;
    const kb = this.settings.keyBindings;
    const kb2 = this.settings.keyBindingsP2 ?? DEFAULT_KEYBINDINGS_P2;
    const twoP = Boolean(this.raceConfig.twoPlayer) && this.phase !== 'testing';
    const code = e.code;

    const isActiveSession =
      this.phase === 'racing' || this.phase === 'countdown' || this.phase === 'testing';

    if (
      code === kb.brake ||
      code === kb.reverse ||
      code === kb.drs ||
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === kb.pit ||
      (twoP &&
        (code === kb2.throttle ||
          code === kb2.brake ||
          code === kb2.reverse ||
          code === kb2.steerLeft ||
          code === kb2.steerRight ||
          code === kb2.drs ||
          code === kb2.ers ||
          code === kb2.pit ||
          code === kb2.lookBack ||
          code === kb2.camera ||
          code === kb2.gearUp ||
          code === kb2.gearDown))
    ) {
      if (isActiveSession) {
        e.preventDefault();
      }
    }

    if (this.phase === 'testing' && code === 'KeyG' && !e.repeat && !this.isBoundAnywhere('KeyG')) {
      this.toggleFreeCam();
      return;
    }

    // In Training Ground Free Cam, route WASD / Q / E / Shift exclusively to camera movement
    if (this.phase === 'testing' && this.freeCamActive) {
      if (code === 'KeyW' || code === 'ArrowUp') { this.freeCamKeys.fwd = true; e.preventDefault(); }
      else if (code === 'KeyS' || code === 'ArrowDown') { this.freeCamKeys.back = true; e.preventDefault(); }
      else if (code === 'KeyA' || code === 'ArrowLeft') { this.freeCamKeys.left = true; e.preventDefault(); }
      else if (code === 'KeyD' || code === 'ArrowRight') { this.freeCamKeys.right = true; e.preventDefault(); }
      else if (code === 'KeyE' || code === 'Space') { this.freeCamKeys.up = true; e.preventDefault(); }
      else if (code === 'KeyQ' || code === 'ControlLeft') { this.freeCamKeys.down = true; e.preventDefault(); }
      else if (code === 'ShiftLeft' || code === 'ShiftRight') { this.freeCamKeys.fast = true; }
      else if (!e.repeat && code === kb.camera) { this.cycleCamera(); }
      else if (!e.repeat && code === 'KeyV' && !this.isBoundAnywhere('KeyV')) {
        this.setCameraMode(this.cameraMode === 'showroom' ? 'tpp_near' : 'showroom');
      }
      return;
    }

    if ((code === kb.pause || (twoP && code === kb2.pause)) && !e.repeat) {
      this.togglePause();
      return;
    }

    if (
      code === 'Backspace' &&
      !e.repeat &&
      this.raceConfig.sessionMode === 'time_trial' &&
      (this.phase === 'racing' || this.phase === 'paused')
    ) {
      e.preventDefault();
      this.resetTimeTrialLap();
      return;
    }

    if (!isActiveSession) return;

    // Player 1 bindings (fallback arrow keys only fire in 1P when unbound elsewhere)
    if (code === kb.throttle || (!twoP && code === 'ArrowUp' && !this.isBoundAnywhere('ArrowUp'))) {
      this.cancelKeyRelease('p1_throttle');
      if (
        !e.repeat &&
        this.phase === 'racing' &&
        this.lightsOutAtMs !== null &&
        this.startReactionMs === null &&
        !this.prevJumpStart
      ) {
        const rawMs = Math.max(0, Math.round(performance.now() - this.lightsOutAtMs));
        this.startReactionMs = rawMs;
        this.startReactionLabel =
          rawMs < 190
            ? 'LIGHTNING'
            : rawMs < 290
              ? 'GREAT'
              : rawMs < 420
                ? 'GOOD'
                : 'SLOW';
      }
      this.input.throttleHeld = true;
    }
    if (code === kb.brake || (!twoP && code === 'Space' && !this.isBoundAnywhere('Space'))) {
      // Braking cancels throttle immediately (DRS stays strictly manual)
      this.cancelKeyRelease('p1_throttle');
      this.input.throttleHeld = false;
      this.input.brakeHeld = true;
    }
    if (code === kb.reverse || (!twoP && code === 'ArrowDown' && !this.isBoundAnywhere('ArrowDown'))) {
      this.cancelKeyRelease('p1_reverse');
      this.input.reverseHeld = true;
    }
    if (code === kb.steerLeft || (!twoP && code === 'ArrowLeft' && !this.isBoundAnywhere('ArrowLeft'))) {
      this.cancelKeyRelease('p1_left');
      this.input.leftHeld = true;
    }
    if (code === kb.steerRight || (!twoP && code === 'ArrowRight' && !this.isBoundAnywhere('ArrowRight'))) {
      this.cancelKeyRelease('p1_right');
      this.input.rightHeld = true;
    }
    if (code === kb.ers) this.input.ersHeld = true;
    if (code === kb.lookBack) this.input.lookBackHeld = true;

    // Player 2 bindings (2P vertical split-screen)
    if (twoP) {
      if (code === kb2.throttle) {
        this.cancelKeyRelease('p2_throttle');
        this.inputP2.throttleHeld = true;
      }
      if (code === kb2.brake) {
        this.inputP2.brakeHeld = true;
      }
      if (code === kb2.reverse) this.inputP2.reverseHeld = true;
      if (code === kb2.steerLeft) this.inputP2.leftHeld = true;
      if (code === kb2.steerRight) this.inputP2.rightHeld = true;
      if (code === kb2.ers) this.inputP2.ersHeld = true;
      if (code === kb2.lookBack) this.inputP2.lookBackHeld = true;
    }

    if (!e.repeat) {
      if (code === kb.drs) {
        this.input.drsHeld = !this.input.drsHeld;
        this.pushNotice(
          this.input.drsHeld ? 'REAR WING OPEN (DRS)' : 'REAR WING CLOSED',
          this.input.drsHeld ? 'More top speed — press again to close' : 'More grip through corners',
          this.input.drsHeld ? 'success' : 'info',
          1.4
        );
      } else if (code === kb.pit) {
        this.togglePitLimiter();
      } else if (code === kb.camera) {
        this.cycleCamera();
      } else if (
        (code === 'Digit1' ||
          code === 'Digit2' ||
          code === 'Digit3' ||
          code === 'Digit4' ||
          code === 'Digit5') &&
        isActiveSession &&
        !this.isBoundAnywhere(code)
      ) {
        const tireOrder: TireCompound[] = ['soft', 'medium', 'hard', 'inter', 'wet'];
        const chosen = tireOrder[code.charCodeAt(5) - 49];
        if (chosen) {
          this.setNextPitTire(chosen);
        }
      } else if (code === 'KeyV' && this.phase === 'testing' && !this.isBoundAnywhere('KeyV')) {
        this.setCameraMode(this.cameraMode === 'showroom' ? 'tpp_near' : 'showroom');
      } else if (code === kb.gearUp) {
        const p = this.getPlayerCar();
        if (p && this.settings.gearbox === 'manual' && p.gear < 8) {
          p.gear = p.gear <= 0 ? 1 : p.gear + 1;
          this.physicsWorker?.postMessage({ type: 'setGear', carId: p.id, gear: p.gear } satisfies PhysicsWorkerCommand);
          this.audio.playShiftPop();
        }
      } else if (code === kb.gearDown) {
        const p = this.getPlayerCar();
        if (p && this.settings.gearbox === 'manual' && p.gear > -1) {
          p.gear = p.gear === 1 ? -1 : p.gear - 1;
          this.physicsWorker?.postMessage({ type: 'setGear', carId: p.id, gear: p.gear } satisfies PhysicsWorkerCommand);
          this.audio.playShiftPop();
        }
      }

      if (twoP) {
        if (code === kb2.drs) {
          this.inputP2.drsHeld = !this.inputP2.drsHeld;
        } else if (code === kb2.pit) {
          this.togglePitLimiterP2();
        } else if (code === kb2.camera) {
          this.cycleCameraP2();
        } else if (code === kb2.gearUp) {
          const p2 = this.getPlayer2Car();
          if (p2 && this.settings.gearbox === 'manual' && p2.gear < 8) {
            p2.gear = p2.gear <= 0 ? 1 : p2.gear + 1;
            this.physicsWorker?.postMessage({ type: 'setGear', carId: p2.id, gear: p2.gear } satisfies PhysicsWorkerCommand);
            this.audio.playShiftPop();
          }
        } else if (code === kb2.gearDown) {
          const p2 = this.getPlayer2Car();
          if (p2 && this.settings.gearbox === 'manual' && p2.gear > -1) {
            p2.gear = p2.gear === 1 ? -1 : p2.gear - 1;
            this.physicsWorker?.postMessage({ type: 'setGear', carId: p2.id, gear: p2.gear } satisfies PhysicsWorkerCommand);
            this.audio.playShiftPop();
          }
        }
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const kb = this.settings.keyBindings;
    const kb2 = this.settings.keyBindingsP2 ?? DEFAULT_KEYBINDINGS_P2;
    const twoP = Boolean(this.raceConfig.twoPlayer) && this.phase !== 'testing';
    const code = e.code;
    if (this.phase === 'testing' && this.freeCamActive) {
      if (code === 'KeyW' || code === 'ArrowUp') this.freeCamKeys.fwd = false;
      else if (code === 'KeyS' || code === 'ArrowDown') this.freeCamKeys.back = false;
      else if (code === 'KeyA' || code === 'ArrowLeft') this.freeCamKeys.left = false;
      else if (code === 'KeyD' || code === 'ArrowRight') this.freeCamKeys.right = false;
      else if (code === 'KeyE' || code === 'Space') this.freeCamKeys.up = false;
      else if (code === 'KeyQ' || code === 'ControlLeft') this.freeCamKeys.down = false;
      else if (code === 'ShiftLeft' || code === 'ShiftRight') this.freeCamKeys.fast = false;
    }

    // Debounce keyup on driving keys to eliminate X11/Linux Firefox auto-repeat flicker (70/80/100)
    if (code === kb.throttle || (!twoP && code === 'ArrowUp' && !this.isBoundAnywhere('ArrowUp'))) {
      this.scheduleKeyRelease('p1_throttle', () => {
        this.input.throttleHeld = false;
      }, 42);
    }
    if (code === kb.brake || (!twoP && code === 'Space' && !this.isBoundAnywhere('Space'))) {
      this.input.brakeHeld = false;
    }
    if (code === kb.reverse || (!twoP && code === 'ArrowDown' && !this.isBoundAnywhere('ArrowDown'))) {
      this.scheduleKeyRelease('p1_reverse', () => {
        this.input.reverseHeld = false;
      }, 32);
    }
    if (code === kb.steerLeft || (!twoP && code === 'ArrowLeft' && !this.isBoundAnywhere('ArrowLeft'))) {
      this.scheduleKeyRelease('p1_left', () => {
        this.input.leftHeld = false;
      }, 28);
    }
    if (code === kb.steerRight || (!twoP && code === 'ArrowRight' && !this.isBoundAnywhere('ArrowRight'))) {
      this.scheduleKeyRelease('p1_right', () => {
        this.input.rightHeld = false;
      }, 28);
    }
    if (code === kb.ers) this.input.ersHeld = false;
    if (code === kb.lookBack) this.input.lookBackHeld = false;

    if (twoP) {
      if (code === kb2.throttle) {
        this.scheduleKeyRelease('p2_throttle', () => {
          this.inputP2.throttleHeld = false;
        }, 42);
      }
      if (code === kb2.brake) this.inputP2.brakeHeld = false;
      if (code === kb2.reverse) this.inputP2.reverseHeld = false;
      if (code === kb2.steerLeft) this.inputP2.leftHeld = false;
      if (code === kb2.steerRight) this.inputP2.rightHeld = false;
      if (code === kb2.ers) this.inputP2.ersHeld = false;
      if (code === kb2.lookBack) this.inputP2.lookBackHeld = false;
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.activeChunk === 'GARAGE') {
      this.garageDragging = true;
      this.garageLastX = e.clientX;
      return;
    }
    if (this.phase === 'testing' && this.freeCamActive) {
      this.freeCamDragging = true;
      this.freeCamLastX = e.clientX;
      this.freeCamLastY = e.clientY;
    }
  }

  private handleMouseUp(): void {
    this.garageDragging = false;
    this.freeCamDragging = false;
  }

  private handleWheel(e: WheelEvent): void {
    if (this.activeChunk === 'GARAGE') {
      this.garageOrbitDist = Math.max(4.6, Math.min(11.5, this.garageOrbitDist + e.deltaY * 0.004));
      return;
    }
    if (this.phase === 'testing' && this.freeCamActive) {
      this.freeCamSpeed = Math.max(1.2, Math.min(20, this.freeCamSpeed - e.deltaY * 0.006));
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.activeChunk === 'GARAGE' && this.garageDragging) {
      const dx = e.clientX - this.garageLastX;
      this.garageLastX = e.clientX;
      this.garageOrbitYaw -= dx * 0.0075;
      return;
    }
    if (this.phase === 'testing' && this.freeCamActive) {
      if (this.freeCamDragging || document.pointerLockElement === this.renderer.domElement) {
        const dx =
          document.pointerLockElement === this.renderer.domElement
            ? e.movementX
            : e.clientX - this.freeCamLastX;
        const dy =
          document.pointerLockElement === this.renderer.domElement
            ? e.movementY
            : e.clientY - this.freeCamLastY;
        this.freeCamLastX = e.clientX;
        this.freeCamLastY = e.clientY;
        this.freeCamYaw -= dx * 0.0045;
        this.freeCamPitch = Math.max(-1.42, Math.min(1.42, this.freeCamPitch - dy * 0.0045));
      }
      this.input.mouseSteer = null;
      return;
    }
    if (
      this.settings.inputMode !== 'mouse' ||
      (this.phase !== 'racing' && this.phase !== 'testing')
    ) {
      this.input.mouseSteer = null;
      return;
    }
    const norm = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.input.mouseSteer = Math.max(-1, Math.min(1, norm));
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.cameraP2.aspect = w / h;
    this.cameraP2.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.wetSpray.setViewport(h, (this.raceConfig.weather ?? 'golden') === 'golden');
    this.postProcessing?.setSize(w, h, this.adaptiveDpr);
  }

  private beginOpeningCameraSweep(): void {
    const p = this.getPlayerCar();
    if (!p) {
      this.openingSweepTimer = 0;
      return;
    }
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const rx = Math.cos(p.yaw);
    const rz = -Math.sin(p.yaw);
    // Smooth elevated rear-3/4 drop-in sweep settling into the chosen FPP or TPP camera
    this.sweepStartPos.set(p.x - fx * 11.5 + rx * 3.8, p.y + 5.6, p.z - fz * 11.5 + rz * 3.8);
    this.sweepStartLook.set(p.x + fx * 6.0, p.y + 0.85, p.z + fz * 6.0);
    this.openingSweepTimer = this.openingSweepDuration;
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.sweepStartPos);
    this.camera.lookAt(this.sweepStartLook);
  }

  private snapCameraToPlayer(): void {
    const p = this.getPlayerCar();
    if (p) {
      this.camYaw = p.yaw;
      this.camRoll = 0;
      this.camera.up.set(0, 1, 0);
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      this.camPos.set(p.x - fx * 6.5, p.y + 2.8, p.z - fz * 6.5);
      this.camLook.set(p.x + fx * 12, p.y + 1.0, p.z + fz * 12);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }
    const p2 = this.getPlayer2Car();
    if (p2) {
      this.camYawP2 = p2.yaw;
      this.camRollP2 = 0;
      this.cameraP2.up.set(0, 1, 0);
      const fx2 = Math.sin(p2.yaw);
      const fz2 = Math.cos(p2.yaw);
      this.cameraP2.position.set(p2.x - fx2 * 6.5, p2.y + 2.8, p2.z - fz2 * 6.5);
      this.cameraP2.lookAt(p2.x + fx2 * 12, p2.y + 1.0, p2.z + fz2 * 12);
    }
  }

  private loop(): void {
    if (this.disposed || !this.engineReady) return;

    const now = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // Pixel ratio is locked at 1 for smooth frame pacing on Intel HD Graphics 5500.
    this.adaptiveDpr = 1;

    if (this.envRig?.ferrisWheel) {
      this.envRig.ferrisWheel.rotation.z += rawDt * 0.08;
    }
    if (this.phase !== 'paused') {
      this.envRig?.updateSky?.(rawDt);
    }

    if (this.isLoading || this.activeChunk === 'RESULTS') {
      // RESULTS chunk keeps heavy rendering & physics paused for near-zero CPU/GPU load
      this.frameId = requestAnimationFrame(() => this.loop());
      return;
    }

    if (this.activeChunk === 'HOME' || this.activeChunk === 'GARAGE') {
      this.elapsedOpening += rawDt;
      this.audio.update(false, 0, MAX_RPM, 0, 0, 0, false, false, false);
      this.updateShowroomCamera(rawDt);
      this.scene.updateMatrixWorld();
      this.renderer.render(this.scene, this.camera);
      this.frameId = requestAnimationFrame(() => this.loop());
      return;
    }

    if (this.phase === 'opening' || this.phase === 'finished') {
      this.elapsedOpening += rawDt;
      this.syncInterpolatedPoses(1);
      this.updateOpeningCamera(rawDt);
      this.audio.update(false, 0, MAX_RPM, 0, 0, 0, false, false, false);
    } else if (
      this.phase === 'countdown' ||
      this.phase === 'racing' ||
      this.phase === 'testing'
    ) {
      const alpha = this.stepSimulation(rawDt);
      this.syncInterpolatedPoses(alpha);
      this.updateVisualRigs(rawDt);
      this.updateRaceCamera(rawDt);
      // Direct zero-rerender DOM ref telemetry callback for speed, gear, RPM shift lights, throttle/brake/ERS
      if (this.onFastTelemetry) {
        const fp = this.getPlayerCar();
        if (fp) {
          this.fastTelemetryBuf.speedKmh = Math.round(Math.abs(fp.measuredSpeedMs) * 3.6);
          this.fastTelemetryBuf.gear = fp.gear;
          this.fastTelemetryBuf.rpmRatio = Math.max(0, Math.min(1, (fp.rpm - IDLE_RPM) / Math.max(1, MAX_RPM - IDLE_RPM)));
          this.fastTelemetryBuf.throttle = fp.throttleActual;
          this.fastTelemetryBuf.brake = fp.brakeActual;
          this.fastTelemetryBuf.ersCharge = fp.ersCharge;
          this.fastTelemetryBuf.drsActive = fp.drsActive;
          this.onFastTelemetry(this.fastTelemetryBuf);
        }
      }
    } else if (this.phase === 'paused') {
      this.audio.update(false, 0, MAX_RPM, 0, 0, 0, false, false, false);
    }

    this.stepParticles(rawDt);

    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const splitScreen =
      Boolean(this.raceConfig.twoPlayer) &&
      !this.raceConfig.isTestingGround &&
      (this.phase === 'countdown' || this.phase === 'racing' || this.phase === 'paused') &&
      this.getPlayer2Index() >= 0;
    const showRearCam =
      this.getEffectiveMirrors(this.settings) &&
      (this.phase === 'countdown' || this.phase === 'racing' || this.phase === 'testing');
    // Render half-resolution rear mirror every 2nd frame on Low/Medium presets (every frame on High)
    this.mirrorFrameTick = (this.mirrorFrameTick + 1) & 1;
    const renderMirrorThisFrame =
      !this.didInitialMirrorRender ||
      this.settings.quality === 'high' ||
      this.mirrorFrameTick === 0;

    // Update spatial scenery chunk culling cleanly based on camera position
    const chunkCullDist =
      this.settings.quality === 'low' ? 420 : this.settings.quality === 'medium' ? 620 : 880;
    this.envRig?.updateChunks?.(this.camera.position.x, this.camera.position.z, chunkCullDist);

    // Update scene-graph matrices ONCE per frame, eliminating redundant traversals across rear mirror & main passes
    this.scene.updateMatrixWorld();
    const prevMatrixAuto = this.scene.matrixWorldAutoUpdate;
    this.scene.matrixWorldAutoUpdate = false;

    if (splitScreen) {
      const halfW = Math.floor(w / 2);
      const rightW = w - halfW;
      this.renderer.setScissorTest(true);

      // Update shadow map every frame while racing so shadows stay locked to fast cars
      if (this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.needsUpdate = true;
      }

      // Left viewport: Player 1
      this.camera.aspect = halfW / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setViewport(0, 0, halfW, h);
      this.renderer.setScissor(0, 0, halfW, h);
      this.renderer.render(this.scene, this.camera);

      // Right viewport: Player 2
      this.cameraP2.aspect = rightW / h;
      this.cameraP2.updateProjectionMatrix();
      this.renderer.setViewport(halfW, 0, rightW, h);
      this.renderer.setScissor(halfW, 0, rightW, h);
      this.renderer.render(this.scene, this.cameraP2);

      // Permanent horizontally-flipped rear-view mirrors inside each split viewport (throttled every 2nd frame on Low/Medium)
      if (showRearCam && this.sideMirrorRT && this.mirrorBlitScene && this.mirrorBlitCam && this.mirrorBlitMat) {
        const rects = getRearMirrorRects(w, h, true);
        const p1Idx = this.getPlayerIndex();
        const prevRT = this.renderer.getRenderTarget();
        if (p1Idx >= 0) {
          if (renderMirrorThisFrame) {
            this.updateRearCameraForPose(this.rearCamera, this.renderCarPoses[p1Idx]);
            const rAsp = rects.p1.width / Math.max(1, rects.p1.height);
            if (Math.abs(this.rearCamera.aspect - rAsp) > 0.002) {
              this.rearCamera.aspect = rAsp;
              this.rearCamera.updateProjectionMatrix();
            }
            this.renderer.setScissorTest(false);
            this.renderer.setRenderTarget(this.sideMirrorRT);
            this.renderer.clear();
            this.renderer.render(this.scene, this.rearCamera);
            this.renderer.setRenderTarget(prevRT);
            this.didInitialMirrorRender = true;
          }
          this.mirrorBlitMat.uniforms.tMirror.value = this.sideMirrorRT.texture;
          const glY = h - rects.p1.top - rects.p1.height;
          this.renderer.setScissorTest(true);
          this.renderer.setViewport(rects.p1.left, glY, rects.p1.width, rects.p1.height);
          this.renderer.setScissor(rects.p1.left, glY, rects.p1.width, rects.p1.height);
          this.renderer.clearDepth();
          this.renderer.render(this.mirrorBlitScene, this.mirrorBlitCam);
        }
        const p2Idx = this.getPlayer2Index();
        if (p2Idx >= 0 && rects.p2) {
          if (!this.rearMirrorP2RT) {
            this.rearMirrorP2RT = new THREE.WebGLRenderTarget(
              Math.min(isIntegratedGpu ? 256 : 384, Math.max(160, Math.floor(w * 0.25))),
              Math.min(isIntegratedGpu ? 80 : 112, Math.max(56, Math.floor(h * 0.2))),
              {
                minFilter: THREE.LinearFilter,
                magFilter: THREE.LinearFilter,
                depthBuffer: true,
                stencilBuffer: false,
              }
            );
          }
          if (renderMirrorThisFrame) {
            this.updateRearCameraForPose(this.rearCameraP2, this.renderCarPoses[p2Idx]);
            const rAsp2 = rects.p2.width / Math.max(1, rects.p2.height);
            if (Math.abs(this.rearCameraP2.aspect - rAsp2) > 0.002) {
              this.rearCameraP2.aspect = rAsp2;
              this.rearCameraP2.updateProjectionMatrix();
            }
            this.renderer.setScissorTest(false);
            this.renderer.setRenderTarget(this.rearMirrorP2RT);
            this.renderer.clear();
            this.renderer.render(this.scene, this.rearCameraP2);
            this.renderer.setRenderTarget(prevRT);
          }
          this.mirrorBlitMat.uniforms.tMirror.value = this.rearMirrorP2RT.texture;
          const glY2 = h - rects.p2.top - rects.p2.height;
          this.renderer.setScissorTest(true);
          this.renderer.setViewport(rects.p2.left, glY2, rects.p2.width, rects.p2.height);
          this.renderer.setScissor(rects.p2.left, glY2, rects.p2.width, rects.p2.height);
          this.renderer.clearDepth();
          this.renderer.render(this.mirrorBlitScene, this.mirrorBlitCam);
        }
      }

      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
    } else {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      const targetAspect = w / h;
      if (Math.abs(this.camera.aspect - targetAspect) > 0.001) {
        this.camera.aspect = targetAspect;
        this.camera.updateProjectionMatrix();
      }
      // Single unified rear-camera render pass shared by BOTH FPP cockpit side mirrors AND top-center HUD mirror
      const p1IdxForMirror = this.getPlayerIndex();
      const mirrorsEnabled = this.getEffectiveMirrors(this.settings);
      const needSideMirror =
        !isSoftwareGl &&
        mirrorsEnabled &&
        this.cameraMode === 'fpp' &&
        (this.phase === 'countdown' || this.phase === 'racing' || this.phase === 'testing') &&
        p1IdxForMirror >= 0;
      const needTopMirror = showRearCam && p1IdxForMirror >= 0;
      const didRenderRearRT =
        Boolean(this.sideMirrorRT) && (needSideMirror || needTopMirror) && p1IdxForMirror >= 0;
      if (didRenderRearRT && this.sideMirrorRT && renderMirrorThisFrame) {
        const rects = getRearMirrorRects(w, h, false);
        this.updateRearCameraForPose(this.rearCamera, this.renderCarPoses[p1IdxForMirror]);
        const rAsp = rects.p1.width / Math.max(1, rects.p1.height);
        if (Math.abs(this.rearCamera.aspect - rAsp) > 0.002) {
          this.rearCamera.aspect = rAsp;
          this.rearCamera.updateProjectionMatrix();
        }
        const prevRT = this.renderer.getRenderTarget();
        this.renderer.setScissorTest(false);
        this.renderer.setRenderTarget(this.sideMirrorRT);
        this.renderer.clear();
        this.renderer.render(this.scene, this.rearCamera);
        this.renderer.setRenderTarget(prevRT);
        this.didInitialMirrorRender = true;
        if (needSideMirror && this.sideMirrorBoundRigIdx !== p1IdxForMirror) {
          const pRig = this.carRigs[p1IdxForMirror];
          if (pRig && pRig.sideMirrorGlassMeshes.length > 0) {
            for (const glass of pRig.sideMirrorGlassMeshes) {
              const mat = glass.material as THREE.MeshStandardMaterial;
              mat.map = this.sideMirrorRT.texture;
              mat.emissiveMap = this.sideMirrorRT.texture;
              mat.emissive.setHex(0xffffff);
              mat.emissiveIntensity = 0.52;
              mat.needsUpdate = true;
            }
            this.sideMirrorBoundRigIdx = p1IdxForMirror;
          }
        }
      }

      this.renderer.render(this.scene, this.camera);

      // Blit the already-rendered rearMirrorRT horizontally flipped into the top-center HUD mirror (zero extra scene draw!)
      if (needTopMirror && didRenderRearRT && this.didInitialMirrorRender && this.sideMirrorRT && this.mirrorBlitScene && this.mirrorBlitCam && this.mirrorBlitMat) {
        const rects = getRearMirrorRects(w, h, false);
        this.mirrorBlitMat.uniforms.tMirror.value = this.sideMirrorRT.texture;
        const glY = h - rects.p1.top - rects.p1.height;
        this.renderer.setScissorTest(true);
        this.renderer.setViewport(rects.p1.left, glY, rects.p1.width, rects.p1.height);
        this.renderer.setScissor(rects.p1.left, glY, rects.p1.width, rects.p1.height);
        this.renderer.clearDepth();
        this.renderer.render(this.mirrorBlitScene, this.mirrorBlitCam);
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, w, h);
      }
    }
    this.scene.matrixWorldAutoUpdate = prevMatrixAuto;

    // Throttle React HUD state updates to ~15–20 Hz (direct DOM refs handle 60 Hz telemetry)
    const emitIntervalMs = this.settings.quality === 'low' ? 110 : this.settings.quality === 'medium' ? 85 : 66;
    if (now - this.lastEmitTime > emitIntervalMs) {
      this.emitTelemetry(false);
      this.lastEmitTime = now;
    }

    if (isSoftwareGl) {
      this.afterDraw(() => this.loop());
    } else {
      this.frameId = requestAnimationFrame(() => this.loop());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepSimulation(dt: number): number {
    if (this.phase === 'countdown') {
      this.countdownTimer += dt;
      const nextLights = Math.min(5, Math.floor(this.countdownTimer / 0.85) + 1);
      if (nextLights !== this.countdownLights && this.countdownTimer < 5 * 0.85) {
        this.countdownLights = nextLights;
        this.setStartLights(nextLights);
        this.audio.playLightBeep(false);
      }
      if (this.countdownTimer >= 5 * 0.85 + this.countdownHoldDuration) {
        this.countdownLights = -1;
        this.setStartLights(-1);
        this.audio.playLightBeep(true);
        this.phase = 'racing';
        this.lightsOutAtMs = performance.now();
        this.pushNotice('LIGHTS OUT AND AWAY WE GO', 'Manual DRS available anytime', 'success', 2.4);
      }
    }

    // Active Red Flag neutralization countdown & clean green-flag resumption
    if (this.redFlagTimer > 0 && this.phase === 'racing') {
      this.redFlagTimer = Math.max(0, this.redFlagTimer - dt);
      for (let i = 0; i < this.carStates.length; i++) {
        const c = this.carStates[i];
        if (Math.abs(c.speed) > 14) {
          c.vx *= Math.pow(0.28, dt);
          c.vz *= Math.pow(0.28, dt);
          c.speed *= Math.pow(0.28, dt);
        }
      }
      if (this.redFlagTimer === 0) {
        this.redFlagReason = null;
        this.pushNotice('GREEN FLAG — TRACK CLEAR', 'Session resumed — push hard!', 'success', 3.0);
      }
    }
    if (this.blackFlagTimer > 0) {
      this.blackFlagTimer = Math.max(0, this.blackFlagTimer - dt);
      if (this.blackFlagTimer === 0) {
        this.blackFlagBanner = null;
      }
    }

    const sessionMode = this.raceConfig.isTestingGround ? 'testing' : (this.raceConfig.sessionMode ?? 'race');
    const qualiDuration =
      this.raceConfig.qualifyingDurationSec ??
      (this.trackData.def.id === 'nordschleife' ? 240 : 120);
    if (sessionMode === 'qualifying' && this.phase === 'racing' && this.raceElapsed >= qualiDuration) {
      this.populateMissingQualifyingTimes();
      this.enterResultsChunk('CHEQUERED FLAG', 'Qualifying complete — grid locked');
      return 1;
    }

    // Dedicated Web Worker path (SharedArrayBuffer / transferable ArrayBuffer zero-overhead sync)
    if (this.physicsWorker && this.physicsWorkerReady) {
      for (let i = 0; i < this.carStates.length; i++) {
        const c = this.carStates[i];
        const prev = this.prevCarPoses[i];
        prev.x = c.x;
        prev.y = c.y;
        prev.z = c.z;
        prev.yaw = c.yaw;
        prev.pitch = c.pitch;
        prev.roll = c.roll;
      }
      this.readSharedBufferToCars();
      this.syncDrsHoldState();
      if (!this.physicsWorkerBusy) {
        this.physicsWorkerBusy = true;
        const p1Src = this.phase === 'testing' && this.freeCamActive ? this.freeCamIdleInput : this.input;
        const retBuf = this.sharedViews && !this.sharedViews.isShared ? this.returnFallbackBuffer : undefined;
        const cmd: PhysicsWorkerCommand = {
          type: 'step',
          dt,
          phaseCode: this.phaseToCode(),
          raceElapsed: this.raceElapsed,
          drsEnabledByRace: this.drsEnabledByRace,
          inputP1Flags: packSanitizedInput(p1Src),
          inputP1Mouse: p1Src.mouseSteer,
          inputP2Flags: packSanitizedInput(this.inputP2),
          inputP2Mouse: this.inputP2.mouseSteer,
          returnBuffer: retBuf,
        };
        if (retBuf) {
          this.returnFallbackBuffer = undefined;
          this.sharedViews = null;
          this.physicsWorker.postMessage(cmd, [retBuf]);
        } else {
          this.physicsWorker.postMessage(cmd);
        }
      }
      return 1;
    }

    this.syncDrsHoldState();

    const FIXED_DT = this.settings.quality === 'low' ? 1 / 60 : PHYSICS_SPEC.FIXED_DT;
    this.accumulator = Math.min(0.05, this.accumulator + dt);
    const isCountingDown = this.phase === 'countdown';
    let aeroTick = 0;
    let substeps = 0;

    while (this.accumulator >= FIXED_DT && substeps < 3) {
      this.accumulator -= FIXED_DT;
      substeps++;

      for (let i = 0; i < this.carStates.length; i++) {
        const c = this.carStates[i];
        const prev = this.prevCarPoses[i];
        prev.x = c.x;
        prev.y = c.y;
        prev.z = c.z;
        prev.yaw = c.yaw;
        prev.pitch = c.pitch;
        prev.roll = c.roll;
      }

      if (!isCountingDown) {
        this.raceElapsed += FIXED_DT;
        stepWeatherState(this.weatherState, FIXED_DT, true);
      }

      if (aeroTick === 0) {
        evaluateAerodynamics(this.carStates, this.trackData, FIXED_DT * 3);
      }
      aeroTick = (aeroTick + 1) % 3;

      if (!isCountingDown) {
        if (this.trackEvolutionTick === 0) {
          this.trackData.stepEvolution(
            this.carStates,
            (this.raceConfig.weather ?? 'golden') === 'rain',
            FIXED_DT * 9
          );
        }
        this.trackEvolutionTick = (this.trackEvolutionTick + 1) % 9;
      }

      for (let i = 0; i < this.carStates.length; i++) {
        const c = this.carStates[i];
        c.drsEligibleForZone =
          Boolean(this.raceConfig.isTestingGround) ||
          (this.drsEnabledByRace && isInsideDrsDetection(c, this.carStates, this.trackData));

        if (c.isPlayer) {
          const activeIn =
            this.phase === 'testing' && this.freeCamActive ? this.freeCamIdleInput : this.input;
          updateProgressiveControls(c, activeIn, this.settings, FIXED_DT, 0);
        } else if (c.isPlayer2) {
          updateProgressiveControls(c, this.inputP2, this.settings, FIXED_DT, 1);
        } else if (!isCountingDown) {
          updateAIControls(c, this.carStates, this.trackData, this.raceConfig, FIXED_DT);
        }

        const res = stepCarPhysics(
          c,
          this.trackData,
          this.settings,
          this.raceConfig,
          this.raceElapsed,
          this.drsEnabledByRace,
          isCountingDown,
          FIXED_DT,
          this.weatherState.wetness
        );

        if (res.crossedLine && c.lastLapTime > 0 && !this.raceConfig.isTestingGround && this.raceConfig.sessionMode !== 'time_trial') {
          let pos = 1;
          for (let r = 0; r < this.carStates.length; r++) {
            if (this.carStates[r] !== c && this.carStates[r].totalProgress > c.totalProgress) pos++;
          }
          this.lapHistory.push({
            carId: c.id,
            driverCode: c.driver.code,
            teamColor:
              c.team.primaryColor === '#161b18' ? c.team.secondaryColor : c.team.primaryColor,
            isPlayer: c.isPlayer,
            lap: Math.max(1, c.lap - 1),
            position: pos,
            lapTimeMs: Math.round(c.lastLapTime * 1000),
            sector1Ms: c.lastS1Ms ?? 0,
            sector2Ms: c.lastS2Ms ?? 0,
            sector3Ms: c.lastS3Ms ?? 0,
            tire: c.tire,
            pitted: Boolean(c.lastLapPitted),
          });
        }

        if (c.isPlayer || c.isPlayer2) {
          if (res.hitWall > 0.06) {
            this.audio.playCollision(res.hitWall);
            if (c.isPlayer) {
              this.impactShake = Math.max(this.impactShake, Math.min(1, res.hitWall));
              if (this.phase === 'testing' && this.labDamage && res.hitWall >= 0.14) {
                const dx = (res.hitWallX ?? c.x) - c.x;
                const dz = (res.hitWallZ ?? c.z) - c.z;
                const fx = Math.sin(c.yaw);
                const fz = Math.cos(c.yaw);
                const rx = Math.cos(c.yaw);
                const rz = -Math.sin(c.yaw);
                this.labDamage.applyImpact(
                  this.carRigs[i],
                  res.hitWall,
                  dx * rx + dz * rz,
                  dx * fx + dz * fz
                );
              }
            } else {
              this.impactShakeP2 = Math.max(this.impactShakeP2, Math.min(1, res.hitWall));
            }
            const sx = res.hitWallX ?? c.x;
            const sy = res.hitWallY ?? c.y + 0.34;
            const sz = res.hitWallZ ?? c.z;
            const spCount = Math.min(16, 5 + Math.round(res.hitWall * 11));
              for (let sp = 0; sp < spCount; sp++) {
                this.spawnSpark(
                  sx + (Math.random() - 0.5) * 0.35,
                  sy + Math.random() * 0.22,
                  sz + (Math.random() - 0.5) * 0.35,
                  -c.vx * 0.28 + (Math.random() - 0.5) * 10,
                  1.8 + Math.random() * 4.8,
                  -c.vz * 0.28 + (Math.random() - 0.5) * 10,
                  0.24 + Math.random() * 0.28
                );
              }
            }
            if (res.scrapeIntensity > 0.05) {
              const sCount = Math.min(8, 2 + Math.round(res.scrapeIntensity * 6));
              const sx = res.scrapeX ?? c.x;
              const sy = res.scrapeY ?? c.y + 0.34;
              const sz = res.scrapeZ ?? c.z;
              for (let sp = 0; sp < sCount; sp++) {
                this.spawnSpark(
                  sx + (Math.random() - 0.5) * 0.18,
                  sy + (Math.random() - 0.1) * 0.16,
                  sz + (Math.random() - 0.5) * 0.18,
                  -c.vx * 0.34 + (Math.random() - 0.5) * 5.2,
                  1.2 + Math.random() * 3.6,
                  -c.vz * 0.34 + (Math.random() - 0.5) * 5.2,
                  0.18 + Math.random() * 0.15
                );
              }
            }
            if (c.isPlayer) {
              this.wallScrapeLevel = res.scrapeIntensity;
              this.brakeLockActive = Boolean(c.frontWheelLock);
              this.boostPadActive = (c.boostTimer ?? 0) > 0;
              if (res.boostTriggered) {
                this.audio.playBoostPad();
                this.impactShake = Math.max(this.impactShake, 0.28);
              }
            }
            if (res.crossedLine) {
            const minLapMs = Math.round(getMinPhysicalLapSec(this.trackData.totalLength) * 1000);
            const lapMs = Math.round(c.lastLapTime * 1000);
            if (c.isPlayer && lapMs >= minLapMs) {
              if (this.raceConfig.sessionMode === 'time_trial') {
                const s1 = c.lastS1Ms ?? 0;
                const s2 = c.lastS2Ms ?? 0;
                const s3 = c.lastS3Ms ?? 0;
                if (s1 > 0 && (this.bestSectorSplitsMs[0] === null || s1 < this.bestSectorSplitsMs[0])) {
                  this.bestSectorSplitsMs[0] = s1;
                }
                if (s2 > 0 && (this.bestSectorSplitsMs[1] === null || s2 < this.bestSectorSplitsMs[1])) {
                  this.bestSectorSplitsMs[1] = s2;
                }
                if (s3 > 0 && (this.bestSectorSplitsMs[2] === null || s3 < this.bestSectorSplitsMs[2])) {
                  this.bestSectorSplitsMs[2] = s3;
                }
                this.lastSectorSplitsMs = [s1 > 0 ? s1 : null, s2 > 0 ? s2 : null, s3 > 0 ? s3 : null];
                if (this.ghostSystem) {
                  const newGhost = this.ghostSystem.commitLapIfBest(lapMs, true);
                  if (newGhost) {
                    this.pushNotice('NEW GHOST SAVED', formatLapMs(lapMs), 'success', 3.0);
                  }
                }
              }
              const isNewPb = saveBestLap(
                this.trackData.def.id,
                lapMs,
                minLapMs
              );
              if (isNewPb && c.lastLapTime === c.bestLapTime) {
                this.pushNotice(
                  'NEW PERSONAL BEST',
                  formatLapMs(c.lastLapTime * 1000),
                  'success',
                  2.8
                );
              }
            }
            if (c.finished) {
              this.phase = 'finished';
              this.pushNotice(
                'CHEQUERED FLAG',
                c.isPlayer2 ? 'Player 2 finished — view standings' : 'Race complete — view standings',
                'success',
                4.5
              );
            }
          }
        }
      }

      const carCollisionsEnabled =
        Boolean(this.raceConfig.carCollisions ?? true) && this.raceConfig.sessionMode !== 'time_trial';
      const bump = resolveCarCollisions(
        this.carStates,
        Boolean(this.raceConfig.fiaRules),
        this.collisionIncidents,
        carCollisionsEnabled
      );
      if (bump > 0.08) {
        this.audio.playCollision(bump);
      }
      if (this.collisionIncidents.length > 0) {
        for (let k = 0; k < this.collisionIncidents.length; k++) {
          const inc = this.collisionIncidents[k];
          const culpritTag = inc.culprit.isPlayer
            ? 'YOU'
            : inc.culprit.isPlayer2
              ? 'P2'
              : `${inc.culprit.driver.code}`;
          const victimTag = inc.victim.isPlayer
            ? 'YOU'
            : inc.victim.isPlayer2
              ? 'P2'
              : `${inc.victim.driver.code}`;

          if (inc.severity === 'dsq') {
            this.blackFlagTimer = 6.5;
            this.blackFlagBanner = {
              culpritCode: inc.culprit.driver.code,
              teamShort: inc.culprit.team.shortName,
              reason: inc.reason,
              isPlayer: inc.culprit.isPlayer || Boolean(inc.culprit.isPlayer2),
            };
            this.pushNotice(
              `BLACK FLAG · ${culpritTag} DISQUALIFIED`,
              `${inc.reason} — removed from classification`,
              'penalty',
              6.5
            );
          } else if (inc.severity === 'drive_through') {
            this.pushNotice(
              `DRIVE-THROUGH PENALTY · ${culpritTag}`,
              `${inc.reason} (${victimTag}) — serve in pit lane`,
              'penalty',
              5.0
            );
          } else if (inc.severity === 'red_flag') {
            this.redFlagTimer = 4.6;
            this.redFlagReason = `${culpritTag} & ${victimTag} — ${inc.reason}`;
            this.pushNotice(
              `RED FLAG · ${culpritTag} +10.0s`,
              `Stewards suspended race after heavy contact with ${victimTag}`,
              'penalty',
              4.6
            );
          } else if (inc.severity === 'penalty_10s') {
            this.pushNotice(
              `FIA STEWARDS · ${culpritTag} +10.0s`,
              `${inc.reason} (${victimTag})`,
              'penalty',
              4.2
            );
          } else if (inc.severity === 'penalty_5s') {
            this.pushNotice(
              `FIA STEWARDS · ${culpritTag} +5.0s`,
              `${inc.reason} (${victimTag})`,
              'penalty',
              3.8
            );
          } else {
            this.pushNotice(
              `STEWARDS WARNING · ${culpritTag}`,
              `${inc.reason} with ${victimTag}`,
              'warning',
              2.8
            );
          }
        }
      }
    }

    return this.accumulator / FIXED_DT;
  }

  private syncInterpolatedPoses(alpha: number): void {
    const t = Math.max(0, Math.min(1, alpha));
    for (let i = 0; i < this.carStates.length; i++) {
      const c = this.carStates[i];
      const prev = this.prevCarPoses[i];
      const out = this.renderCarPoses[i];
      out.x = prev.x + (c.x - prev.x) * t;
      out.y = prev.y + (c.y - prev.y) * t;
      out.z = prev.z + (c.z - prev.z) * t;
      out.yaw = lerpAngle(prev.yaw, c.yaw, t);
      out.pitch = prev.pitch + (c.pitch - prev.pitch) * t;
      out.roll = lerpAngle(prev.roll, c.roll, t);
    }
  }

  private updateVisualRigs(dt: number): void {
    const playerIdx = this.getPlayerIndex();
    const pPose = playerIdx >= 0 ? this.renderCarPoses[playerIdx] : null;
    this.visualFrameTick = (this.visualFrameTick + 1) & 1;
    const isRain = this.atmosphere.preset === 'rain';
    const isGolden = this.atmosphere.preset === 'golden';
    const ghostActive =
      !(this.raceConfig.carCollisions ?? true) &&
      (this.raceConfig.sessionMode ?? 'race') !== 'time_trial';
    if (ghostActive !== this.lastGhostActive) {
      this.lastGhostActive = ghostActive;
      for (let g = 0; g < this.carStates.length; g++) {
        const gs = this.carStates[g];
        this.carRigs[g]?.setGhostTransparency(ghostActive && !gs.isPlayer && !gs.isPlayer2, 0.24);
      }
    }
    for (let i = 0; i < this.carStates.length; i++) {
      const c = this.carStates[i];
      const pose = this.renderCarPoses[i];
      const rig = this.carRigs[i];

      let renderY = pose.y;
      // Zero-GC conditional 6-point swept raycast fallback strictly for player/P2 when near edge, airborne/landing, or off-spline
      if ((c.isPlayer || c.isPlayer2) && this.envRig?.drivableMeshes && this.trackData) {
        this.trackData.queryAnalyticalSurface(pose.x, pose.z, c.s, this.groundSurfScratch);
        const needRayFallback =
          Boolean(c.airborne) ||
          (c.vy ?? 0) < -2.0 ||
          this.groundSurfScratch.nearEdge ||
          this.groundSurfScratch.offTrack;
        if (needRayFallback) {
          const meshes = this.envRig.drivableMeshes;
          const fx = Math.sin(pose.yaw);
          const fz = Math.cos(pose.yaw);
          const rx = Math.cos(pose.yaw);
          const rz = -Math.sin(pose.yaw);
          const sinP = Math.sin(pose.pitch);
          const cosP = Math.cos(pose.pitch);
          const sinRcosP = Math.sin(pose.roll) * cosP;
          const WHEEL_RADIUS = 0.33;
          let maxSupportY = renderY;

          for (let pt = 0; pt < 6; pt++) {
            const lx = this.wheelRayLocalX[pt];
            const lz = this.wheelRayLocalZ[pt];
            const wx = pose.x + lx * rx + lz * fx;
            const wz = pose.z + lx * rz + lz * fz;
            const localYOff = lx * sinRcosP - lz * sinP;
            const currPtY = pose.y + localYOff;
            const prevPtY =
              pt === 0 ? c._prevYFL :
              pt === 1 ? c._prevYFR :
              pt === 2 ? c._prevYRL :
              pt === 3 ? c._prevYRR :
              pt === 4 ? c._prevYFW : c._prevYRD;
            const sweptPrevY = prevPtY ?? (currPtY + Math.max(0, -(c.vy ?? 0) * 0.018));
            const startY = Math.max(currPtY, sweptPrevY) + WHEEL_RADIUS + 0.65;
            const rayLen = startY - (currPtY - WHEEL_RADIUS - 0.15);

            this.groundRayOrigin.set(wx, startY, wz);
            this.groundRaycaster.set(this.groundRayOrigin, this.groundRayDir);
            this.groundRaycaster.near = 0;
            this.groundRaycaster.far = Math.max(0.5, rayLen);
            this.groundRayHits.length = 0;
            this.groundRaycaster.intersectObjects(meshes, false, this.groundRayHits);
            if (this.groundRayHits.length > 0) {
              const hitY = this.groundRayHits[0].point.y;
              const reqY = hitY - localYOff + 0.006;
              if (reqY > maxSupportY && reqY - pose.y < 1.2) {
                maxSupportY = reqY;
              }
            }
          }
          if (maxSupportY > renderY) {
            renderY = maxSupportY;
            c.y = Math.max(c.y, renderY);
          }
        }
      }

      rig.root.position.set(pose.x, renderY, pose.z);
      rig.root.rotation.x = pose.pitch;
      rig.root.rotation.y = pose.yaw;
      rig.root.rotation.z = pose.roll;
      // Distance-based LOD proxy (>35 m) + visibility culling for distant AI cars
      const isSplitView = Boolean(this.raceConfig.twoPlayer) && !this.raceConfig.isTestingGround;
      const refX = !isSplitView ? this.camera.position.x : pPose?.x ?? 0;
      const refZ = !isSplitView ? this.camera.position.z : pPose?.z ?? 0;
      let stride = 1;
      if (!c.isPlayer && !c.isPlayer2 && (pPose !== null || !isSplitView)) {
        const dxL = pose.x - refX;
        const dzL = pose.z - refZ;
        const distSq = dxL * dxL + dzL * dzL;
        const cullSq = isIntegratedGpu ? 340 * 340 : 540 * 540;
        rig.root.visible = distSq <= cullSq;
        if (!rig.root.visible) continue;
        const tier = this.carLod.resolveTier(i, distSq);
        stride = this.carLod.getUpdateStride(tier);
      } else {
        rig.root.visible = true;
      }
      if (c.isPlayer) {
        const isFppView = this.freeCamActive || this.cameraMode === 'fpp' || this.cameraMode === 'halo';
        rig.driverHeadGroup.visible = this.freeCamActive || !isFppView;
        rig.setInteriorVisible(isFppView);
      } else if (c.isPlayer2) {
        const isFppP2 = this.cameraModeP2 === 'fpp' || this.cameraModeP2 === 'halo';
        rig.driverHeadGroup.visible = !isFppP2;
        rig.setInteriorVisible(isFppP2);
      }
      if (c.isPlayer || c.isPlayer2 || stride === 1 || (i + this.visualFrameTick) % stride === 0) {
        const normRpm = Math.max(0, Math.min(1, (c.rpm - IDLE_RPM) / Math.max(1, MAX_RPM - IDLE_RPM)));
        const isDecelerating =
          c.brakeActual > 0.08 || (c.throttleActual < 0.05 && Math.abs(c.speed) > 12);
        rig.setTireCompound(c.tire);
        rig.updateVisuals(
          c.steerAngle,
          c.wheelSpin,
          0,
          0,
          c.drsActive,
          c.brakeActual,
          Math.sin(this.raceElapsed * 14) > 0 && c.ersCharge < 0.25,
          c.gear,
          Math.abs(c.measuredSpeedMs) * 3.6,
          normRpm,
          c.pitLimiter,
          stride > 1 ? dt * stride : dt,
          c.ersCharge,
          Math.sin(this.raceElapsed * 18) > 0 && normRpm >= 0.95,
          c.isPlayer && this.raceConfig.sessionMode === 'time_trial' ? this.lastGhostDeltaMs : null,
          isDecelerating
        );
      }

      if (c.isPlayer && this.ghostSystem && this.phase === 'racing' && this.raceConfig.sessionMode === 'time_trial') {
        this.ghostSystem.recordStep(c.currentLapTime, dt, {
          x: pose.x,
          y: pose.y,
          z: pose.z,
          yaw: pose.yaw,
          pitch: pose.pitch,
          roll: pose.roll,
          steerAngle: c.steerAngle,
        });
        this.lastGhostDeltaMs = this.ghostSystem.updatePlayback(c.currentLapTime, dt);
      }

      const pSpawnScale = this.settings.quality === 'low' ? 0.4 : 1;
      if (
        (c.isPlayer || c.isPlayer2 || Math.random() < 0.2 * pSpawnScale) &&
        Math.random() < pSpawnScale
      ) {
        if (
          c.surface === 'gravel' &&
          Math.abs(c.speed) > 10 &&
          Math.random() < 0.62
        ) {
          this.spawnParticle(
            pose.x + (Math.random() - 0.5) * 1.4,
            pose.y + 0.14,
            pose.z + (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 2.4,
            1.2 + Math.random() * 1.5,
            (Math.random() - 0.5) * 2.4,
            isGolden ? 0.84 : 0.74,
            isGolden ? 0.68 : 0.64,
            0.44,
            0.46
          );
        } else if (
          c.surface === 'grass' &&
          Math.abs(c.speed) > 12 &&
          Math.random() < 0.55
        ) {
          // Crisp low-profile dirt/turf kick-up flecks (no green smoke clouds)
          const sinY = Math.sin(pose.yaw);
          const cosY = Math.cos(pose.yaw);
          const side = Math.random() < 0.5 ? -0.78 : 0.78;
          const isTurf = Math.random() < 0.35;
          this.spawnParticle(
            pose.x - sinY * 1.35 + cosY * side + (Math.random() - 0.5) * 0.3,
            pose.y + 0.08,
            pose.z - cosY * 1.35 - sinY * side + (Math.random() - 0.5) * 0.3,
            -sinY * 1.6 + (Math.random() - 0.5) * 1.8,
            0.7 + Math.random() * 1.15,
            -cosY * 1.6 + (Math.random() - 0.5) * 1.8,
            isTurf ? 0.28 : 0.42,
            isTurf ? 0.34 : 0.31,
            isTurf ? 0.16 : 0.19,
            0.22 + Math.random() * 0.11
          );
        } else if (
          (isRain || this.weatherState.wetness > 0.14) &&
          this.getEffectiveRainEffects(this.settings) &&
          Math.abs(c.speed) > 12 &&
          (c.isPlayer || c.isPlayer2 || Math.random() < 0.72)
        ) {
          // AAA 2-layer wet-track spray: sharp water jets + expanding rooster-tail mist plumes
          const effectiveWet = isRain ? Math.max(0.75, this.weatherState.wetness) : this.weatherState.wetness;
          const allowMist = this.getEffectiveDetail(this.settings) !== 'low';
          this.wetSpray.setViewport(this.container.clientHeight || window.innerHeight, isGolden);
          this.wetSpray.emitCarSpray(
            pose.x,
            pose.y,
            pose.z,
            pose.yaw,
            c.speed,
            effectiveWet,
            c.isPlayer || Boolean(c.isPlayer2),
            allowMist
          );
        } else if (c.slipMag > 0.72 && Math.abs(c.speed) > 20 && Math.random() < 0.48) {
          this.spawnParticle(
            pose.x - Math.sin(pose.yaw) * 1.6,
            pose.y + 0.22,
            pose.z - Math.cos(pose.yaw) * 1.6,
            (Math.random() - 0.5) * 1.2,
            0.8 + Math.random(),
            (Math.random() - 0.5) * 1.2,
            isGolden ? 0.96 : 0.88,
            isGolden ? 0.86 : 0.88,
            isGolden ? 0.72 : 0.9,
            0.55
          );
        }
        // High-speed titanium floor-plank sparks (same timing; crisp 6-spark bouncing streaks)
        if (
          (c.isPlayer || c.isPlayer2) &&
          ((c.surface === 'kerb' && Math.abs(c.speed) > 38 && Math.random() < 0.42) ||
            (Math.abs(c.speed) > 74 && Math.random() < 0.28))
        ) {
          const sinY = Math.sin(pose.yaw);
          const cosY = Math.cos(pose.yaw);
          const rx = cosY;
          const rz = -sinY;
          const groundY = pose.y + 0.025;
          for (let sIdx = 0; sIdx < 6; sIdx++) {
            const backSpd = 14 + Math.random() * 24;
            const sideJit = (Math.random() - 0.5) * 0.48;
            const sideVel = (Math.random() - 0.5) * 2.8;
            this.spawnSpark(
              pose.x - sinY * 1.48 + rx * sideJit,
              groundY + 0.03,
              pose.z - cosY * 1.48 + rz * sideJit,
              -sinY * backSpd + rx * sideVel,
              0.5 + Math.random() * 3.8,
              -cosY * backSpd + rz * sideVel,
              0.22 + Math.random() * 0.14,
              groundY
            );
          }
        }
        // Brake failure metal-on-metal scraping sparks & thick brake smoke plumes (front hubs)
        if (c.isPlayer || c.isPlayer2) {
          const brakeSpeed = Math.abs(c.speed);
          if (c.brakesFailed && c.brakeActual > 0.12 && brakeSpeed > 3.5) {
            const sinY = Math.sin(pose.yaw);
            const cosY = Math.cos(pose.yaw);
            const rx = cosY;
            const rz = -sinY;
            const groundY = pose.y + 0.025;
            const hubY = pose.y + 0.3;
            const intensity = Math.min(1, 0.45 + brakeSpeed / 55) * Math.min(1, c.brakeActual + 0.25);
            for (const side of [-1, 1]) {
              const hx = pose.x + sinY * 1.62 + rx * side * 0.82;
              const hz = pose.z + cosY * 1.62 + rz * side * 0.82;
              const sparkCount = Math.max(2, Math.round(3 + intensity * 4));
              for (let sIdx = 0; sIdx < sparkCount; sIdx++) {
                const backSpd = 9 + Math.random() * 18;
                const sideVel = side * (1.2 + Math.random() * 2.8) + (Math.random() - 0.5) * 1.6;
                this.spawnSpark(
                  hx + (Math.random() - 0.5) * 0.16,
                  hubY + (Math.random() - 0.5) * 0.12,
                  hz + (Math.random() - 0.5) * 0.16,
                  -sinY * backSpd + rx * sideVel,
                  0.6 + Math.random() * 3.4,
                  -cosY * backSpd + rz * sideVel,
                  0.24 + Math.random() * 0.16,
                  groundY
                );
              }
              // Dense acrid smoke billowing from failed front brake rotors
              for (let mIdx = 0; mIdx < 2; mIdx++) {
                const shade = 0.72 + Math.random() * 0.2;
                this.spawnParticle(
                  hx + (Math.random() - 0.5) * 0.22,
                  hubY + Math.random() * 0.15,
                  hz + (Math.random() - 0.5) * 0.22,
                  -sinY * (2.5 + Math.random() * 3.5) + rx * side * (0.8 + Math.random() * 1.6),
                  0.9 + Math.random() * 1.4,
                  -cosY * (2.5 + Math.random() * 3.5) + rz * side * (0.8 + Math.random() * 1.6),
                  shade,
                  shade * 0.98,
                  shade * 0.95,
                  0.58 + intensity * 0.25
                );
              }
            }
          } else if ((c.brakeHealth ?? 1) < 0.25 && c.brakeActual > 0.55 && brakeSpeed > 15 && Math.random() < 0.55) {
            // Early thermal warning wisps before brakes completely fail
            const sinY = Math.sin(pose.yaw);
            const cosY = Math.cos(pose.yaw);
            const rx = cosY;
            const rz = -sinY;
            const side = Math.random() < 0.5 ? -1 : 1;
            const hx = pose.x + sinY * 1.62 + rx * side * 0.82;
            const hz = pose.z + cosY * 1.62 + rz * side * 0.82;
            this.spawnParticle(
              hx,
              pose.y + 0.34,
              hz,
              -sinY * 2.2 + rx * side * 0.9,
              0.8 + Math.random() * 0.9,
              -cosY * 2.2 + rz * side * 0.9,
              0.82,
              0.8,
              0.78,
              0.38
            );
          }
        }
      }
    }

    if (playerIdx >= 0) {
      const p = this.carStates[playerIdx];
      const pPose = this.renderCarPoses[playerIdx];

      if (p.gear !== this.lastGear && p.gear > this.lastGear && p.speed > 10) {
        this.audio.playShiftPop();
      }
      this.lastGear = p.gear;

      // True light-space orthonormal basis texel snapping eliminates shadow shimmering & lag
      const elevDeg = this.weatherState.sunElevationDeg;
      const azDeg = this.atmosphere.sunAzimuth + this.weatherState.sunAzimuthOffsetDeg;
      const elevRad = THREE.MathUtils.degToRad(elevDeg);
      const azRad = THREE.MathUtils.degToRad(azDeg);
      const dirX = Math.cos(elevRad) * Math.sin(azRad);
      const dirY = Math.sin(elevRad);
      const dirZ = Math.cos(elevRad) * Math.cos(azRad);
      if (this.dirLight.castShadow) {
        const effShadows = this.getEffectiveShadows(this.settings);
        const sRes = effShadows === 'high' ? 1024 : 512;
        const frustumHalf = effShadows === 'high' ? 24 : 20;
        const texelSize = (frustumHalf * 2) / sRes;
        _shadowLightDir.set(dirX, dirY, dirZ).normalize();
        _shadowRight.crossVectors(_worldUp, _shadowLightDir).normalize();
        if (_shadowRight.lengthSq() < 0.001) _shadowRight.set(1, 0, 0);
        _shadowUp.crossVectors(_shadowLightDir, _shadowRight).normalize();
        _shadowTargetPos.set(pPose.x, pPose.y, pPose.z);
        const uCoord = Math.round(_shadowTargetPos.dot(_shadowRight) / texelSize) * texelSize;
        const vCoord = Math.round(_shadowTargetPos.dot(_shadowUp) / texelSize) * texelSize;
        const wCoord = _shadowTargetPos.dot(_shadowLightDir);
        this.dirLight.target.position
          .set(0, 0, 0)
          .addScaledVector(_shadowRight, uCoord)
          .addScaledVector(_shadowUp, vCoord)
          .addScaledVector(_shadowLightDir, wCoord);
      } else {
        this.dirLight.target.position.set(pPose.x, pPose.y, pPose.z);
      }
      this.dirLight.position.set(
        this.dirLight.target.position.x + dirX * 140,
        this.dirLight.target.position.y + dirY * 140,
        this.dirLight.target.position.z + dirZ * 140
      );
      this.envRig?.updateSunDirection?.(elevDeg, azDeg);

      // Fallback reaction capture for gamepad/mouse/pre-held throttle after lights out
      if (
        this.phase === 'racing' &&
        this.lightsOutAtMs !== null &&
        this.startReactionMs === null &&
        !p.jumpStart &&
        (p.throttleActual > 0.14 || this.input.throttleHeld)
      ) {
        const rawMs = Math.max(0, Math.round(performance.now() - this.lightsOutAtMs));
        if (rawMs < 40 && this.input.throttleHeld) {
          this.startReactionMs = 0;
          this.startReactionLabel = 'JUMP START';
          p.jumpStart = true;
          p.penaltySec += 5;
        } else {
          this.startReactionMs = rawMs;
          this.startReactionLabel =
            rawMs < 190
              ? 'LIGHTNING'
              : rawMs < 290
                ? 'GREAT'
                : rawMs < 420
                  ? 'GOOD'
                  : 'SLOW';
        }
      }

      if (p.jumpStart && !this.prevJumpStart) {
        this.prevJumpStart = true;
        this.startReactionMs = 0;
        this.startReactionLabel = 'JUMP START';
        this.pushNotice('JUMP START PENALTY', '+5.0s time penalty applied', 'penalty', 4.0);
      }
      if (p.trackWarnings > this.prevTrackWarnings) {
        this.prevTrackWarnings = p.trackWarnings;
        if (p.trackWarnings === 3) {
          this.pushNotice('BLACK & WHITE FLAG', 'Final warning for track limits', 'warning', 3.5);
        } else if (p.trackWarnings >= 4) {
          this.pushNotice('TRACK LIMITS PENALTY', '+5.0s added to race time', 'penalty', 3.8);
        } else {
          this.pushNotice(
            `TRACK LIMITS ${p.trackWarnings}/3`,
            'Keep two wheels inside white lines',
            'warning',
            2.4
          );
        }
      }
      if (p.penaltySec > this.prevPenaltySec && !p.jumpStart && p.pitSpeedPenalized) {
        this.prevPenaltySec = p.penaltySec;
        this.pushNotice('PIT LANE SPEEDING', '+5.0s penalty (Limit 80 km/h)', 'penalty', 3.8);
      }
      this.prevPenaltySec = p.penaltySec;
      const pBrakesFailed = Boolean(p.brakesFailed);
      if (pBrakesFailed && !this.prevBrakesFailed) {
        this.pushNotice(
          'BRAKE FAILURE',
          'Brakes shot — metal grinding! Enter pit lane to replace',
          'penalty',
          5.0
        );
      }
      this.prevBrakesFailed = pBrakesFailed;
      if (p.pitStopCount > this.prevPitStops) {
        this.prevPitStops = p.pitStopCount;
        this.pushNotice(
          'PIT STOP COMPLETE (2.4s)',
          `Fresh ${TIRE_SPECS[p.tire].label} & brakes fitted`,
          'success',
          3.2
        );
      }

      const effScrape = Math.max(this.wallScrapeLevel, p.wallScrapeIntensity ?? 0);
      this.audio.update(
        true,
        p.rpm,
        MAX_RPM,
        p.throttleActual,
        p.measuredSpeedMs * 3.6,
        p.slipMag,
        p.surface === 'kerb',
        p.aeroState === 'turbulent',
        p.pitLimiter,
        effScrape,
        this.weatherState.wetness,
        this.boostPadActive || (p.boostTimer ?? 0) > 0,
        this.brakeLockActive || Boolean(p.frontWheelLock)
      );
      this.wallScrapeLevel *= Math.exp(-dt * 10);
    }

    const p2Idx = this.getPlayer2Index();
    if (p2Idx >= 0) {
      const p2 = this.carStates[p2Idx];
      if (p2.gear !== this.lastGearP2 && p2.gear > this.lastGearP2 && p2.speed > 10) {
        this.audio.playShiftPop();
      }
      this.lastGearP2 = p2.gear;
      if (p2.jumpStart && !this.prevJumpStartP2) {
        this.prevJumpStartP2 = true;
        this.pushNotice('P2 JUMP START', '+5.0s time penalty applied', 'penalty', 3.4);
      }
      if (p2.trackWarnings > this.prevTrackWarningsP2) {
        this.prevTrackWarningsP2 = p2.trackWarnings;
        if (p2.trackWarnings >= 4) {
          this.pushNotice('P2 TRACK LIMITS PENALTY', '+5.0s added to P2 time', 'penalty', 3.2);
        }
      }
      if (p2.penaltySec > this.prevPenaltySecP2 && !p2.jumpStart && p2.pitSpeedPenalized) {
        this.pushNotice('P2 PIT SPEEDING', '+5.0s penalty (Limit 80 km/h)', 'penalty', 3.2);
      }
      this.prevPenaltySecP2 = p2.penaltySec;
      if (p2.pitStopCount > this.prevPitStopsP2) {
        this.prevPitStopsP2 = p2.pitStopCount;
        this.pushNotice(
          'P2 PIT STOP COMPLETE',
          `Fresh ${TIRE_SPECS[p2.tire].label} fitted`,
          'success',
          2.8
        );
      }
    }
  }

  private syncDrsHoldState(): void {
    // DRS is 100% manual for players — never auto-open or auto-close on brake, lift, or zone exit.
  }

  private updateShowroomCamera(dt: number): void {
    this.camera.up.set(0, 1, 0);
    const isGarage = this.activeChunk === 'GARAGE';
    if (isGarage) {
      if (!this.garageDragging) {
        this.garageOrbitYaw += dt * 0.14;
      }
      if (this.showroomTurntableGroup) this.showroomTurntableGroup.rotation.y = 0;
      if (this.carRigs[0]) this.carRigs[0].root.rotation.y = 0;
      const angle = this.garageOrbitYaw;
      const dist = this.garageOrbitDist;
      const height = 1.8;
      _camDesired.set(Math.sin(angle) * dist, height, Math.cos(angle) * dist);
      _lookAt.set(1.15, 0.72, -0.2);
    } else {
      // Rotate the platform + car exactly one full circle with smooth ease-out, then stand still
      this.showroomSpinTimer = Math.min(this.showroomSpinDuration, this.showroomSpinTimer + dt);
      const t = Math.min(1, this.showroomSpinTimer / this.showroomSpinDuration);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const spinAngle = t >= 1 ? 0 : easeOut * Math.PI * 2;
      if (this.showroomTurntableGroup) this.showroomTurntableGroup.rotation.y = spinAngle;
      if (this.carRigs[0]) this.carRigs[0].root.rotation.y = spinAngle;

      // Frame both the hero RB22 on its platform and the lowered REDLINE GP panel right behind it
      _camDesired.set(3.85, 1.72, 7.55);
      _lookAt.set(-0.25, 1.05, -1.65);
    }
    const damp = 1 - Math.exp(-dt * 8);
    this.camPos.lerp(_camDesired, damp);
    this.camLook.lerp(_lookAt, damp);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateOpeningCamera(dt: number): void {
    const playerIdx = this.getPlayerIndex();
    if (playerIdx < 0) return;
    const pose = this.renderCarPoses[playerIdx];

    this.camera.up.set(0, 1, 0);
    const angle = pose.yaw + 0.52 + Math.sin(this.elapsedOpening * 0.24) * 0.42;
    const dist = 7.4 + Math.sin(this.elapsedOpening * 0.18) * 1.1;
    const height = 2.05 + Math.cos(this.elapsedOpening * 0.21) * 0.45;
    _camDesired.set(
      pose.x + Math.sin(angle) * dist,
      pose.y + height,
      pose.z + Math.cos(angle) * dist
    );
    _lookAt.set(pose.x, pose.y + 0.65, pose.z + Math.cos(pose.yaw) * 0.8);

    const damp = 1 - Math.exp(-dt * 6);
this.camPos.lerp(_camDesired, damp);
this.camLook.lerp(_lookAt, damp);
this.camera.position.copy(this.camPos);
this.camera.lookAt(this.camLook);
if (Math.abs(this.camera.fov - 50) > 0.05) {
this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 50, 6, dt);
this.camera.updateProjectionMatrix();
}
this.dirLight.target.position.set(pose.x, pose.y, pose.z);
const oElevDeg = this.weatherState.sunElevationDeg;
const oAzDeg = this.atmosphere.sunAzimuth + this.weatherState.sunAzimuthOffsetDeg;
const oElevRad = THREE.MathUtils.degToRad(oElevDeg);
const oAzRad = THREE.MathUtils.degToRad(oAzDeg);
this.dirLight.position.set(
  pose.x + Math.cos(oElevRad) * Math.sin(oAzRad) * 140,
  pose.y + Math.sin(oElevRad) * 140,
  pose.z + Math.cos(oElevRad) * Math.cos(oAzRad) * 140
);
this.envRig?.updateSunDirection?.(oElevDeg, oAzDeg);
}
private updateCameraForCar(
  cam: THREE.PerspectiveCamera,
  p: CarState,
  pose: RenderPose,
  mode: CameraMode,
  camState: { yaw: number; roll: number; impactShake: number; headSurge: number },
  input: PlayerInputState,
  dt: number,
  isSplitScreen = false
): void {
  const speedKmh = p.measuredSpeedMs * 3.6;
  const dirSign = input.lookBackHeld ? -1 : 1;
  camState.impactShake = Math.max(0, camState.impactShake - dt * 3.8);
  const kerbVib =
    p.surface === 'kerb' && speedKmh > 28
      ? Math.min(0.032, 0.007 + this.trackData.getKerbBump() * 0.018)
      : 0;
  const vib =
    kerbVib +
    (p.aeroState === 'turbulent' ? 0.007 * p.turbulenceFactor : 0) +
    camState.impactShake * 0.075;
  const jitterX = vib > 0 ? Math.sin(this.raceElapsed * 31) * vib * 0.45 : 0;
  const jitterY = vib > 0 ? Math.cos(this.raceElapsed * 39) * vib * 0.42 : 0;
  // Slightly widen vertical FOV in vertical split-screen so half-width viewports keep good corner sightlines
  const splitFovBoost = isSplitScreen && mode !== 'showroom' ? 9 : 0;
  const targetFov =
    mode === 'showroom'
      ? 48
      : this.settings.fovBase +
        splitFovBoost +
        (mode === 'fpp' ? 4 : 0) +
        (speedKmh / 350) * (mode === 'fpp' ? 10 : 13) +
        (p.drsOpenFrac ?? (p.drsActive ? 1 : 0)) * 2.4;
  const nextFov = THREE.MathUtils.damp(cam.fov, targetFov, 4.2, dt);
  if (Math.abs(nextFov - cam.fov) > 0.05) {
    cam.fov = nextFov;
    cam.updateProjectionMatrix();
  }
  const pfx = Math.sin(pose.yaw);
  const pfz = Math.cos(pose.yaw);
  const prx = Math.cos(pose.yaw);
  const prz = -Math.sin(pose.yaw);
  const upX = -Math.sin(pose.roll) * prx;
  const upY = Math.cos(pose.roll);
  const upZ = -Math.sin(pose.roll) * prz;
  cam.up.set(upX, upY, upZ).normalize();
  if (mode === 'showroom') {
    this.showroomAngle += dt * 0.36;
    const orbitYaw = pose.yaw + Math.PI + Math.sin(this.showroomAngle) * 0.95;
    const dist = 5.4;
    const height = 1.68;
    cam.position.set(
      pose.x + Math.sin(orbitYaw) * dist + upX * height,
      pose.y + upY * height,
      pose.z + Math.cos(orbitYaw) * dist + upZ * height
    );
    _camTarget.set(
      pose.x - pfx * 0.35 + upX * 0.72,
      pose.y + upY * 0.72,
      pose.z - pfz * 0.35 + upZ * 0.72
    );
    cam.lookAt(_camTarget);
    return;
  }
  if (mode === 'fpp') {
    // Realistic driver eye-level inside the open cockpit tub behind the Halo pillar with dynamic head-motion sway
    const targetSurge = Math.max(-0.028, Math.min(0.036, (p.brakeActual - p.throttleActual * 0.62) * 0.034));
    camState.headSurge = THREE.MathUtils.damp(camState.headSurge, targetSurge, 9.5, dt);
    const speedVib = Math.min(0.0046, Math.max(0, (speedKmh - 140) / 220) * 0.0042);
    const vibX = speedVib > 0 ? Math.sin(this.raceElapsed * 30) * speedVib * 0.55 : 0;
    const vibY = speedVib > 0 ? Math.cos(this.raceElapsed * 41) * speedVib * 0.85 : 0;
    const eyeFwd = 0.42 + camState.headSurge;
    const eyeUp = 0.77 - Math.max(0, camState.headSurge) * 0.2 + jitterY * 0.45 + vibY;
    const headLat = -p.steerAngle * 0.044;
    cam.position.set(
      pose.x + pfx * eyeFwd + prx * headLat + upX * eyeUp + jitterX * 0.45 + vibX,
      pose.y + upY * eyeUp,
      pose.z + pfz * eyeFwd + prz * headLat + upZ * eyeUp
    );
    const apexLook = Math.max(-3.6, Math.min(3.6, p.steerAngle * 7.2));
    const pitchDip = (p.brakeActual - p.throttleActual * 0.45) * 0.32;
    _camTarget.set(
      pose.x + pfx * 24 * dirSign + prx * apexLook + upX * (0.635 - pitchDip),
      pose.y + upY * (0.635 - pitchDip),
      pose.z + pfz * 24 * dirSign + prz * apexLook + upZ * (0.635 - pitchDip)
    );
    cam.lookAt(_camTarget);
    const shakeRoll = camState.impactShake > 0.02 ? (Math.random() - 0.5) * camState.impactShake * 0.05 : 0;
    camState.roll = THREE.MathUtils.damp(camState.roll, p.steerAngle * 0.082, 9.5, dt);
    cam.rotation.z += camState.roll + shakeRoll;
    return;
  }
  if (mode === 'halo') {
    // Center Halo / front T-cam POV mounted directly atop the Halo arch crest (z=0.78, y=0.855)
    const apexOffset = Math.max(-2.6, Math.min(2.6, p.steerAngle * 5.2));
    const eyeFwd = 0.98 * dirSign;
    const eyeUp = 0.89 + jitterY * 0.65;
    cam.position.set(
      pose.x + pfx * eyeFwd + upX * eyeUp + jitterX * 0.65,
      pose.y + upY * eyeUp,
      pose.z + pfz * eyeFwd + upZ * eyeUp
    );
    _camTarget.set(
      pose.x + pfx * 28 * dirSign + prx * apexOffset + upX * 0.67,
      pose.y + upY * 0.67,
      pose.z + pfz * 28 * dirSign + prz * apexOffset + upZ * 0.67
    );
    cam.lookAt(_camTarget);
    return;
  }
if (mode === 'tcam') {
    const apexOffset = Math.max(-2.2, Math.min(2.2, p.steerAngle * 4.5));
    const tcamHeight = 1.68; // Adjust this single value (e.g., 1.55 - 1.85) so banked turns stay centered
    cam.position.set(
      pose.x - pfx * 0.42 * dirSign + upX * tcamHeight + jitterX,
      pose.y + upY * tcamHeight + jitterY,
      pose.z - pfz * 0.42 * dirSign + upZ * tcamHeight
    );
    _camTarget.set(
      pose.x + pfx * 36 * dirSign + prx * apexOffset + upX * 0.92,
      pose.y + upY * 0.92,
      pose.z + pfz * 36 * dirSign + prz * apexOffset + upZ * 0.92
    );
    cam.lookAt(_camTarget);
    return;
  }
let yawDiff = pose.yaw - camState.yaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
  if (input.lookBackHeld || Math.abs(yawDiff) > 1.2) {
    camState.yaw = pose.yaw;
  } else {
    const angularDamp = mode === 'tpp_near' ? 14 : 11;
    camState.yaw += yawDiff * (1 - Math.exp(-dt * angularDamp));
  }
  const cfx = Math.sin(camState.yaw);
  const cfz = Math.cos(camState.yaw);
  const accelPull = Math.max(-0.2, Math.min(0.42, (speedKmh / 340) * 0.42));
  const backDist = (mode === 'tpp_near' ? 4.25 : 8.8) + accelPull;
const height = mode === 'tpp_near' ? 2.55 : 3.05;

  cam.position.set(
    pose.x - cfx * backDist * dirSign + upX * height + jitterX,
    pose.y + upY * height + jitterY,
    pose.z - cfz * backDist * dirSign + upZ * height
  );
  _camTarget.set(
    pose.x + pfx * 11 * dirSign + upX * 0.88,
    pose.y + upY * 0.88,
    pose.z + pfz * 11 * dirSign + upZ * 0.88
  );
  cam.lookAt(_camTarget);
}

  private updateRearCameraForPose(cam: THREE.PerspectiveCamera, pose: RenderPose): void {
    const pfx = Math.sin(pose.yaw);
    const pfz = Math.cos(pose.yaw);
    const prx = Math.cos(pose.yaw);
    const prz = -Math.sin(pose.yaw);
    const upX = -Math.sin(pose.roll) * prx;
    const upY = Math.cos(pose.roll);
    const upZ = -Math.sin(pose.roll) * prz;
    cam.up.set(upX, upY, upZ).normalize();
    // Mount cleanly above the T-cam looking straight rearward over the rear wing
    cam.position.set(
      pose.x - pfx * 0.25 + upX * 1.38,
      pose.y + upY * 1.38,
      pose.z - pfz * 0.25 + upZ * 1.38
    );
    _camTarget.set(
      pose.x - pfx * 48 + upX * 0.92,
      pose.y + upY * 0.92,
      pose.z - pfz * 48 + upZ * 0.92
    );
    cam.lookAt(_camTarget);
  }

private updateRaceCamera(dt: number): void {
  const isSplit =
    Boolean(this.raceConfig.twoPlayer) &&
    !this.raceConfig.isTestingGround &&
    (this.phase === 'countdown' || this.phase === 'racing' || this.phase === 'paused') &&
    this.getPlayer2Index() >= 0;

  const playerIdx = this.getPlayerIndex();
  if (this.phase === 'testing' && this.freeCamActive) {
    const cp = Math.cos(this.freeCamPitch);
    const sp = Math.sin(this.freeCamPitch);
    const cy = Math.cos(this.freeCamYaw);
    const sy = Math.sin(this.freeCamYaw);
    this.freeCamForward.set(-sy * cp, sp, -cy * cp).normalize();
    this.freeCamRight.set(cy, 0, -sy).normalize();
    const speed = this.freeCamSpeed * (this.freeCamKeys.fast ? 2.5 : 1) * dt;
    if (this.freeCamKeys.fwd) this.freeCamPos.addScaledVector(this.freeCamForward, speed);
    if (this.freeCamKeys.back) this.freeCamPos.addScaledVector(this.freeCamForward, -speed);
    if (this.freeCamKeys.right) this.freeCamPos.addScaledVector(this.freeCamRight, speed);
    if (this.freeCamKeys.left) this.freeCamPos.addScaledVector(this.freeCamRight, -speed);
    if (this.freeCamKeys.up) this.freeCamPos.y += speed;
    if (this.freeCamKeys.down) this.freeCamPos.y -= speed;
    if (playerIdx >= 0) {
      const floorY = this.renderCarPoses[playerIdx].y + 0.18;
      if (this.freeCamPos.y < floorY) this.freeCamPos.y = floorY;
    } else if (this.freeCamPos.y < 0.22) {
      this.freeCamPos.y = 0.22;
    }
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.freeCamPos);
    _camTarget.copy(this.freeCamPos).add(this.freeCamForward);
    this.camera.lookAt(_camTarget);
    if (Math.abs(this.camera.fov - 52) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 52, 8, dt);
      this.camera.updateProjectionMatrix();
    }
  } else if (playerIdx >= 0) {
    this.camState1.yaw = this.camYaw;
    this.camState1.roll = this.camRoll;
    this.camState1.impactShake = this.impactShake;
    this.camState1.headSurge = this.headSurge;
    this.updateCameraForCar(
      this.camera,
      this.carStates[playerIdx],
      this.renderCarPoses[playerIdx],
      this.cameraMode,
      this.camState1,
      this.input,
      dt,
      isSplit
    );
    this.camYaw = this.camState1.yaw;
    this.camRoll = this.camState1.roll;
    this.impactShake = this.camState1.impactShake;
    this.headSurge = this.camState1.headSurge;

    // Smooth opening camera sweep/drop-in settling into the chosen FPP or TPP pose
    if (this.openingSweepTimer > 0 && !this.isLoading && this.phase !== 'paused') {
      this.openingSweepTimer = Math.max(0, this.openingSweepTimer - dt);
      const progress = 1 - this.openingSweepTimer / this.openingSweepDuration;
      const eased = 1 - Math.pow(1 - progress, 3);
      this.sweepTargetPos.copy(this.camera.position);
      this.camera.position.lerpVectors(this.sweepStartPos, this.sweepTargetPos, eased);
      _camDesired.lerpVectors(this.sweepStartLook, _camTarget, eased);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(_camDesired);
    }
  }

  const p2Idx = this.getPlayer2Index();
  if (p2Idx >= 0 && this.raceConfig.twoPlayer && this.phase !== 'testing') {
    this.camState2.yaw = this.camYawP2;
    this.camState2.roll = this.camRollP2;
    this.camState2.impactShake = this.impactShakeP2;
    this.camState2.headSurge = this.headSurgeP2;
    this.updateCameraForCar(
      this.cameraP2,
      this.carStates[p2Idx],
      this.renderCarPoses[p2Idx],
      this.cameraModeP2,
      this.camState2,
      this.inputP2,
      dt,
      isSplit
    );
    this.camYawP2 = this.camState2.yaw;
    this.camRollP2 = this.camState2.roll;
    this.impactShakeP2 = this.camState2.impactShake;
    this.headSurgeP2 = this.camState2.headSurge;
  }
}

private buildCarSnapshot(
  p: CarState,
  camMode: CameraMode,
  sorted: CarState[],
  standings: StandingEntry[],
  includeStandings: boolean
): TelemetrySnapshot {
  const pIdx = sorted.findIndex((c) => c.id === p.id);
  const gapAheadSec =
    pIdx > 0
      ? Math.max(
          0.01,
          ((sorted[pIdx - 1].totalProgress - p.totalProgress) * this.trackData.totalLength) /
            Math.max(40, p.speed || 55)
        )
      : null;
  const gapBehindSec =
    pIdx >= 0 && pIdx < sorted.length - 1
      ? Math.max(
          0.01,
          ((p.totalProgress - sorted[pIdx + 1].totalProgress) * this.trackData.totalLength) /
            Math.max(40, p.speed || 55)
        )
      : null;
  let flag: FlagState = 'none';
  if (p.disqualified) flag = 'black';
  else if (this.phase === 'finished') flag = 'chequered';
  else if (this.redFlagTimer > 0) flag = 'red';
  else if (p.trackWarnings === 3) flag = 'bw';
  else if (p.wrongWay) flag = 'yellow';
  else if (this.raceElapsed < 3.5 && this.phase === 'racing') flag = 'green';
  else if (gapBehindSec !== null && gapBehindSec < 0.9 && sorted[pIdx + 1].lap > p.lap)
    flag = 'blue';

  const pitEntryDistM = Math.round(
    forwardWrapDist(p.s, this.trackData.def.pitLaneStartS) * this.trackData.totalLength
  );

  return {
    phase: this.phase,
    cameraMode: camMode,
    speedKmh: p.measuredSpeedMs * 3.6,
    distanceMeters: p.odometerMeters,
    rpm: p.rpm,
    maxRpm: MAX_RPM,
    gear: p.gear,
    throttle: p.throttleActual,
    brake: p.brakeActual,
    steer: p.steerRaw,
    drsAvailable: p.drsAvailable,
    drsActive: p.drsActive,
    drsOpenFrac: p.drsOpenFrac ?? (p.drsActive ? 1 : 0),
    drsZone: p.drsZone,
    drsEnabledByRace: this.drsEnabledByRace,
    ersCharge: p.ersCharge,
    ersActive: p.ersActive,
    aeroState: p.aeroState,
    slipstreamGainKmh: Math.round(p.slipstreamFactor * 18),
    turbulenceLossPct: Math.round(p.turbulenceFactor * 27),
    surface: p.surface,
    tireCompound: p.tire,
    tireWear: p.tireWear,
    tireTemp: Math.round(p.tireTemp),
    brakeHealth: p.brakeHealth ?? 1,
    brakesFailed: Boolean(p.brakesFailed),
    showBrakeHealth:
      !this.raceConfig.isTestingGround &&
      (typeof this.raceConfig.campaignRoundIndex === 'number' ||
        this.raceConfig.sessionMode === 'time_trial'),
    fuelKg: Math.round(p.fuelKg * 10) / 10,
    inPitLane: p.inPitLane,
    pitLimiter: p.pitLimiter,
    pitRequested: p.pitRequested,
    pitStopProgress: p.pitStopped ? Math.min(1, p.pitTimer / 2.45) : 0,
    pitNextTire: p.pitNextTire,
    pitSpeedWarning: p.inPitLane && p.measuredSpeedMs * 3.6 > 80,
    pitEntryDistM,
    pitApproach: pitEntryDistM < 220 && !p.inPitLane,
    lap: Math.min(p.lap, this.raceConfig.laps || 999),
    totalLaps: this.raceConfig.laps,
    position: pIdx + 1,
    totalCars: this.carStates.length,
    currentLapMs: p.currentLapTime * 1000,
    lastLapMs: p.lastLapTime * 1000,
    bestLapMs: p.bestLapTime * 1000,
    sector: p.sector,
    penaltySec: p.penaltySec,
    trackWarnings: p.trackWarnings,
    flag,
    countdownLights: this.countdownLights,
    jumpStart: p.jumpStart,
    wrongWay: p.wrongWay,
    gapAheadSec,
    gapBehindSec,
    standings: includeStandings ? standings : [],
    minimapCars: this.carStates.map((c) => ({
      x: c.x,
      z: c.z,
      color: c.isPlayer
        ? '#e10600'
        : c.isPlayer2
        ? '#22d3ee'
        : c.team.primaryColor === '#161b18'
        ? c.team.secondaryColor
        : c.team.primaryColor,
      isPlayer: c.isPlayer || Boolean(c.isPlayer2),
    })),
    notice: this.notice,
    disqualified: Boolean(p.disqualified),
    dsqReason: p.dsqReason,
    blackFlagBanner: this.blackFlagBanner,
    mandatoryStopDone: p.mandatoryStopDone,
    downforceKg: p.downforceKg,
    gravityLoadKg: p.gravityLoadKg,
    invertedAngleDeg: p.invertedAngleDeg,
    detachedFromCeiling: p.detachedFromCeiling,
    airborne: Boolean(p.airborne),
    steerAngleDeg: Math.round(((p.steerAngle * 180) / Math.PI) * 10) / 10,
    maxSteerAngleDeg: this.settings.steeringMaxAngleDeg ?? 21,
    weather: this.raceConfig.weather ?? 'golden',
    wetness: this.weatherState.wetness,
    ghostDeltaMs: this.ghostSystem ? this.lastGhostDeltaMs : null,
    ghostAvailable: this.ghostSystem ? this.ghostSystem.hasGhost() : false,
    ghostBestMs: this.ghostSystem ? this.ghostSystem.getBestLapMs() : 0,
    sectorSplitsMs:
      this.raceConfig.sessionMode === 'time_trial'
        ? [
            p.s1TimeMs && p.s1TimeMs > 0 ? p.s1TimeMs : this.lastSectorSplitsMs[0],
            p.s2TimeMs && p.s2TimeMs > 0 ? p.s2TimeMs : this.lastSectorSplitsMs[1],
            p.s1TimeMs && p.s2TimeMs ? null : this.lastSectorSplitsMs[2],
          ]
        : undefined,
    bestSectorSplitsMs:
      this.raceConfig.sessionMode === 'time_trial'
        ? [...this.bestSectorSplitsMs]
        : undefined,
    labDamagePct:
      this.phase === 'testing' && this.labDamage ? this.labDamage.getSnapshot().pct : undefined,
    lapHistory: this.phase === 'finished' ? this.lapHistory : undefined,
    freeCamActive: this.phase === 'testing' && this.freeCamActive,
    sessionMode: this.raceConfig.isTestingGround ? 'testing' : (this.raceConfig.sessionMode ?? 'race'),
    sessionTimeLeftSec:
      (this.raceConfig.sessionMode ?? 'race') === 'qualifying'
        ? Math.max(
            0,
            (this.raceConfig.qualifyingDurationSec ??
              (this.trackData.def.id === 'nordschleife' ? 240 : 120)) - this.raceElapsed
          )
        : undefined,
    campaignRound:
      typeof this.raceConfig.campaignRoundIndex === 'number'
        ? this.raceConfig.campaignRoundIndex + 1
        : undefined,
    campaignTotalRounds:
      typeof this.raceConfig.campaignRoundIndex === 'number' ? 8 : undefined,
    startReactionMs: p.isPlayer ? this.startReactionMs : null,
    startReactionLabel: p.isPlayer ? this.startReactionLabel : null,
    redFlagActive: this.redFlagTimer > 0,
    redFlagReason: this.redFlagReason,
  };
}

private emitTelemetry(force: boolean): void {
  if (this.activeChunk === 'RESULTS' && this.lastResultsSnapshot) {
    this.onTelemetry(this.lastResultsSnapshot);
    return;
  }
  const p = this.getPlayerCar();
  if (!p) return;
  const activeMode = this.raceConfig.isTestingGround ? 'testing' : (this.raceConfig.sessionMode ?? 'race');

  let sorted: CarState[];
  let standings: StandingEntry[];
  let minimapCarsOverride: Array<{ x: number; z: number; color: string; isPlayer: boolean }> | null = null;

  const canUseWorker = Boolean(this.standingsWorker) && !force && this.phase !== 'opening' && this.phase !== 'finished';
  if (canUseWorker && this.standingsWorker) {
    if (!this.workerBusy) {
      const carsPayload: WorkerCarInput[] = this.carStates.map((c) => ({
        id: c.id,
        code: c.driver.code,
        name: c.driver.name,
        teamId: c.team.id,
        teamShort: c.team.shortName,
        teamColor:
          c.team.primaryColor === '#161b18' ? c.team.secondaryColor : c.team.primaryColor,
        number: c.driver.number,
        lap: c.lap,
        totalProgress: c.totalProgress,
        bestLapTime: c.bestLapTime,
        lastLapTime: c.lastLapTime,
        penaltySec: c.penaltySec,
        pitStopCount: c.pitStopCount,
        tire: c.tire,
        isPlayer: c.isPlayer,
        isPlayer2: Boolean(c.isPlayer2),
        finished: c.finished,
        finishTime: c.finishTime,
        disqualified: Boolean(c.disqualified),
        dsqReason: c.dsqReason,
        speed: c.speed,
        x: c.x,
        z: c.z,
      }));
      const req: StandingsWorkerRequest = {
        seq: ++this.workerSeq,
        activeMode,
        totalLength: this.trackData.totalLength,
        cars: carsPayload,
      };
      this.workerBusy = true;
      this.standingsWorker.postMessage(req);
    }

    if (this.latestWorkerResult && this.latestWorkerResult.standings.length === this.carStates.length) {
      const byId = new Map<string, CarState>();
      for (const c of this.carStates) byId.set(c.id, c);
      sorted = this.latestWorkerResult.sortedIds
        .map((id) => byId.get(id))
        .filter((c): c is CarState => Boolean(c));
      standings = this.latestWorkerResult.standings;
      minimapCarsOverride = this.latestWorkerResult.minimapCars;
    } else {
      sorted = [...this.carStates];
      standings = [];
    }
  } else {
    sorted = [...this.carStates].sort((a, b) => {
      if (Boolean(a.disqualified) !== Boolean(b.disqualified)) {
        return a.disqualified ? 1 : -1;
      }
      if (activeMode === 'qualifying') {
        const aHas = a.bestLapTime > 0;
        const bHas = b.bestLapTime > 0;
        if (aHas && bHas) return a.bestLapTime - b.bestLapTime;
        if (aHas) return -1;
        if (bHas) return 1;
        return b.totalProgress - a.totalProgress;
      }
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    const leader = sorted[0];
    standings = sorted.map((c, idx) => {
      const gapDist = (leader.totalProgress - c.totalProgress) * this.trackData.totalLength;
      const gapSec =
        activeMode === 'qualifying'
          ? idx === 0
            ? 0
            : leader.bestLapTime > 0 && c.bestLapTime > 0
            ? Math.max(0.001, c.bestLapTime - leader.bestLapTime)
            : 0
          : idx === 0
          ? 0
          : Math.max(0.05, gapDist / Math.max(48, leader.speed || 58));
      return {
        id: c.id,
        code: c.driver.code,
        name: c.driver.name,
        teamId: c.team.id,
        teamShort: c.team.shortName,
        teamColor:
          c.team.primaryColor === '#161b18' ? c.team.secondaryColor : c.team.primaryColor,
        number: c.driver.number,
        position: idx + 1,
        lap: c.lap,
        totalProgress: c.totalProgress,
        gapSec,
        bestLap: c.bestLapTime * 1000,
        lastLap: c.lastLapTime * 1000,
        penaltySec: c.penaltySec,
        pitStops: c.pitStopCount,
        tire: c.tire,
        isPlayer: c.isPlayer,
        playerNum: c.isPlayer ? 1 : c.isPlayer2 ? 2 : undefined,
        finished: c.finished,
        finishTime: c.finishTime * 1000,
        disqualified: Boolean(c.disqualified),
        dsqReason: c.dsqReason,
      };
    });
  }

  if (this.notice && performance.now() > this.notice.expiresAt) {
    this.notice = null;
  }
  const includeStandings = force || this.phase !== 'opening';
  const snap = this.buildCarSnapshot(p, this.cameraMode, sorted, standings, includeStandings);
  if (minimapCarsOverride) {
    snap.minimapCars = minimapCarsOverride;
  }
  const p2 = this.getPlayer2Car();
  const isTwoPlayer = Boolean(this.raceConfig.twoPlayer) && !this.raceConfig.isTestingGround && Boolean(p2);
  snap.twoPlayer = isTwoPlayer;
  if (isTwoPlayer && p2) {
    snap.player2 = this.buildCarSnapshot(p2, this.cameraModeP2, sorted, [], false);
    if (minimapCarsOverride) {
      snap.player2.minimapCars = minimapCarsOverride;
    }
  }
  if (this.phase === 'finished') {
    this.lastResultsSnapshot = snap;
  }
  this.onTelemetry(snap);
}
public getTrackOutline(): Array<{ x: number; z: number }> {
const out: Array<{ x: number; z: number }> = [];
const step = Math.max(1, Math.floor(this.trackData.sampleCount / 90));
for (let i = 0; i < this.trackData.sampleCount; i += step) {
out.push({ x: this.trackData.posX[i], z: this.trackData.posZ[i] });
}
return out;
}
public dispose(): void {
this.disposed = true;
this.clearAllReleaseTimers();
cancelAnimationFrame(this.frameId);
clearTimeout(this.frameId);
window.removeEventListener('keydown', this.boundKeyDown);
window.removeEventListener('keyup', this.boundKeyUp);
window.removeEventListener('mousemove', this.boundMouseMove);
window.removeEventListener('mouseup', this.boundMouseUp);
this.renderer.domElement.removeEventListener('mousedown', this.boundMouseDown);
this.renderer.domElement.removeEventListener('wheel', this.boundWheel);
window.removeEventListener('resize', this.boundResize);
window.removeEventListener('blur', this.boundBlur);
document.removeEventListener('visibilitychange', this.boundVisibility);
this.standingsWorker?.terminate();
this.standingsWorker = null;
this.physicsWorker?.terminate();
this.physicsWorker = null;
this.physicsWorkerReady = false;
this.sharedViews = null;
if (this.ghostSystem) {
  this.ghostSystem.dispose(this.scene);
  this.ghostSystem = null;
}
this.labDamage = null;
this.audio.dispose();
for (const d of this.showroomDisposables) {
  d.dispose();
}
this.showroomDisposables = [];
this.envRig?.dispose();
this.particles.points.geometry.dispose();
(this.particles.points.material as THREE.Material).dispose();
this.sparkStreaks.dispose();
this.wetSpray.dispose();
this.ambientParticles.points.geometry.dispose();
this.ambientParticles.material.dispose();
this.particleTexSoft.dispose();
if (this.sideMirrorRT) {
for (const rig of this.carRigs) {
for (const glass of rig.sideMirrorGlassMeshes) {
const mat = glass.material as THREE.MeshStandardMaterial;
if (mat.map === this.sideMirrorRT.texture) mat.map = null;
if (mat.emissiveMap === this.sideMirrorRT.texture) mat.emissiveMap = null;
}
}
this.sideMirrorRT.dispose();
this.sideMirrorRT = null;
}
if (this.rearMirrorP2RT) {
this.rearMirrorP2RT.dispose();
this.rearMirrorP2RT = null;
}
this.mirrorBlitGeo?.dispose();
this.mirrorBlitMat?.dispose();
this.mirrorBlitGeo = null;
this.mirrorBlitMat = null;
this.mirrorBlitScene = null;
this.mirrorBlitCam = null;
for (const rig of this.carRigs) {
rig.dispose();
}
disposeSharedCarAssets(this.sharedAssets);
this.postProcessing?.dispose();
this.postProcessing = null;
if (this.pmremTarget) {
this.pmremTarget.dispose();
this.pmremTarget = null;
}
this.pmremGenerator.dispose();
this.renderer.dispose();
if (this.renderer.domElement.parentNode === this.container) {
this.container.removeChild(this.renderer.domElement);
}
}
}
export interface RearMirrorRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function getRearMirrorRects(
  w: number,
  h: number,
  splitScreen: boolean
): { p1: RearMirrorRect; p2: RearMirrorRect | null } {
  if (splitScreen) {
    const halfW = Math.floor(w / 2);
    const rightW = w - halfW;
    const mw = Math.round(Math.max(128, Math.min(220, halfW * 0.44)));
    const mh = Math.round(Math.max(46, Math.min(58, h * 0.085)));
    const top = 12;
    return {
      p1: { left: Math.round((halfW - mw) * 0.5), top, width: mw, height: mh },
      p2: { left: halfW + Math.round((rightW - mw) * 0.5), top, width: mw, height: mh },
    };
  }
  const mw = Math.round(Math.max(180, Math.min(320, w * 0.28)));
  const mh = Math.round(Math.max(54, Math.min(72, h * 0.1)));
  const top = 12;
  return {
    p1: { left: Math.round((w - mw) * 0.5), top, width: mw, height: mh },
    p2: null,
  };
}

export function formatLapMs(ms: number): string {
  if (!ms || ms <= 0) return '--:--.---';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const millis = Math.floor(ms % 1000);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

