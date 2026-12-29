import { TrackDefinition } from '../types';

export const SALT_FLATS_JUMP_TRACK: TrackDefinition = {
  id: 'salt_flats_jump',
  name: 'Apex Skyworks — Hyper Canyon',
  location: 'Crimson Spire Gorge, USA',
  country: 'USA',
  lapsHint: 'Hyper Jumps & Turbo Pads',
  lengthMeters: 9730,
  width: 20.0,
  runoffWidth: 13.5,
  wallHeight: 1.8,
  kerbWidth: 2.1,
  kerbHeight: 0.14,
  hasGravel: true,
  gravelGrip: 0.62,
  gravelDrag: 2.0,
  kerbGrip: 0.92,
  kerbBump: 0.014,
  bankingSpan: 0.08,
  pitLaneStartS: 0.96,
  pitLaneEndS: 0.045,
  pitBoxS: 0.01,
  pitSide: -1,
  drsZones: [
    { detectionS: 0.0, startS: 0.02, endS: 0.21 },
    { detectionS: 0.35, startS: 0.39, endS: 0.56 },
    { detectionS: 0.72, startS: 0.75, endS: 0.92 },
  ],
  boostPads: [
    { s: 0.055, lengthS: 0.0085, lateral: 0.0, width: 6.8, boostMs: 22, color: '#00f0ff' },
    { s: 0.165, lengthS: 0.0095, lateral: 0.0, width: 7.4, boostMs: 28, color: '#00f0ff' },
    { s: 0.332, lengthS: 0.008, lateral: -2.0, width: 6.2, boostMs: 20, color: '#ffbe0b' },
    { s: 0.588, lengthS: 0.009, lateral: 0.0, width: 6.8, boostMs: 26, color: '#00f0ff' },
    { s: 0.668, lengthS: 0.009, lateral: 0.0, width: 6.8, boostMs: 26, color: '#ff006e' },
    { s: 0.785, lengthS: 0.0085, lateral: 1.5, width: 6.4, boostMs: 22, color: '#ffbe0b' },
    { s: 0.945, lengthS: 0.009, lateral: 0.0, width: 7.0, boostMs: 24, color: '#00f0ff' },
  ],
  launchGates: [
    { s: 0.244, label: 'SKY LEAP 92M', color: '#00f0ff' },
    { s: 0.308, label: 'MESA DECK', color: '#ffbe0b' },
    { s: 0.625, label: 'CAMELBACK I', color: '#00f0ff' },
    { s: 0.703, label: 'CAMELBACK II', color: '#ff006e' },
    { s: 0.905, label: 'HYPER BOWL 21°', color: '#ffbe0b' },
  ],
  environmentType: 'sunset',
  skyTop: '#0b1130',
  skyHorizon: '#ff5e3a',
  fogColor: '#e07b53',
  fogDensity: 0.00034,
  sunColor: '#ffd166',
  sunIntensity: 2.95,
  sunElevation: 14,
  sunAzimuth: 138,
  groundColor: '#b85d3c',
  groundColorAlt: '#5e2c26',
  kerbPrimary: '#00f0ff',
  kerbSecondary: '#ffbe0b',
  ambientCool: '#67e8f9',
  downforceLevel: 'Hyper-Boost Low Drag',
  description:
    'Completely redesigned twilight canyon circuit featuring 7 working turbo boost pads, illuminated sky-leap gates, a 92m Colossus canyon jump, twin boosted camelback double-hops, helix corkscrew S-curves, and a 21.5° banked Hyper-Bowl slingshot.',
  asphaltTone: '#1f2430',
  bestLapRef: 94,
  grid: { startOffsetM: 10.0, slotSpacingM: 8.0, lateralOffsetM: 3.4, poleSide: -1 },
  aiPack: { paceMul: 1.0, errorRate: 0.0, aggression: 0.72, preferredStops: 1 },
  controlPoints: [
    // 1. Hyper Launch Runway (1,900m flat with 2 working turbo boost pads)
    [0, 0.0, -450],
    [0, 0.0, 150],
    [0, 0.0, 750],
    [0, 0.0, 1300],
    [0, 0.0, 1600],

    // 2. The Colossus Sky-Ramp (0m -> 92m steep launch into open canyon sky)
    [0, 26.0, 1730],
    [0, 62.0, 1850],
    [0, 92.0, 1950],

    // 3. Deep Caldera Canyon Valley directly below flight arc
    [0, 10.0, 2140],
    [0, 8.0, 2320],

    // 4. High Mesa Landing Deck (y = 68m) into sweeping elevated cliff curve
    [0, 68.0, 2490],
    [0, 64.0, 2790],
    [65, 56.0, 3140],
    [220, 44.0, 3460],

    // 5. Helix Skyway Corkscrew S-Curves plunging down the gorge ridge
    [470, 28.0, 3660],
    [740, 16.0, 3500],
    [860, 26.0, 3170],
    [800, 14.0, 2790],

    // 6. Twin Boosted Camelback Double-Hops (floating airtime crests!)
    [720, 12.0, 2430],
    [720, 52.0, 2060],
    [720, 10.0, 1680],
    [720, 48.0, 1300],
    [720, 8.0, 900],

    // 7. Slingshot Straight & 21.5° Banked Hyper-Bowl Return Loop
    [720, 0.0, 340],
    [690, 0.0, -240],
    [560, 0.0, -680],
    [320, 0.0, -840],
    [80, 0.0, -760],
  ],
  bankingPoints: [
    // Elevated mesa cliff sweep
    { s: 0.385, angle: -0.28, span: 0.06 },
    // Helix plunge right-hand bank
    { s: 0.455, angle: -0.37, span: 0.065 },
    // Corkscrew counter-banked whip left
    { s: 0.525, angle: 0.33, span: 0.055 },
    // Hyper-Bowl slingshot (~21.5 degrees)
    { s: 0.905, angle: -0.375, span: 0.09 },
  ],
};
