import { TrackDefinition } from '../types';

export const SALT_FLATS_JUMP_TRACK: TrackDefinition = {
  id: 'salt_flats_jump',
  name: 'Bonneville Salt Flats & Canyon Leap',
  location: 'Utah Desert, USA',
  country: 'USA',
  lapsHint: 'Extreme Speed & Jump',
  lengthMeters: 8650,
  width: 18.0,
  runoffWidth: 14.0,
  wallHeight: 1.65,
  kerbWidth: 1.9,
  kerbHeight: 0.12,
  hasGravel: true,
  gravelGrip: 0.56,
  gravelDrag: 2.6,
  kerbGrip: 0.88,
  kerbBump: 0.018,
  bankingSpan: 0.065,
  pitLaneStartS: 0.96,
  pitLaneEndS: 0.06,
  pitBoxS: 0.015,
  pitSide: -1,
  drsZones: [
    { detectionS: 0.01, startS: 0.03, endS: 0.27 },
    { detectionS: 0.42, startS: 0.46, endS: 0.68 },
  ],
  environmentType: 'sunset',
  skyTop: '#16325c',
  skyHorizon: '#f59e0b',
  fogColor: '#e09f5a',
  fogDensity: 0.00042,
  sunColor: '#fde68a',
  sunIntensity: 2.6,
  sunElevation: 22,
  sunAzimuth: 145,
  groundColor: '#d6c7b2',
  groundColorAlt: '#b89f7d',
  kerbPrimary: '#dc2626',
  kerbSecondary: '#facc15',
  ambientCool: '#93c5fd',
  downforceLevel: 'Low-Drag Extreme',
  description:
    '2.4 km Bonneville Salt Flat straight to hold 375 km/h for 10 seconds without DRS, launching off a 76m canyon ramp (requires 345+ km/h) onto a high desert plateau and sweeping downhill.',
  asphaltTone: '#282c34',
  bestLapRef: 94,
  grid: { startOffsetM: 10.0, slotSpacingM: 8.0, lateralOffsetM: 3.1, poleSide: -1 },
  aiPack: { paceMul: 1.0, errorRate: 0.0, aggression: 0.55, preferredStops: 1 },
  controlPoints: [
    // 1. 2,400m Flat Salt Flat Straight (z = -350 to +2050):
    //    ~1,275m to reach 375.5 km/h without DRS + ~1,045m (10 full seconds) held at max speed!
    [0, 0.0, -350],
    [0, 0.0, 250],
    [0, 0.0, 950],
    [0, 0.0, 1650],
    [0, 0.0, 2050],

    // 2. Extreme Launch Ramp (climbs 0m -> 76m over 320m at ~13.4 deg)
    [0, 22.0, 2160],
    [0, 52.0, 2280],
    [0, 76.0, 2370],

    // 3. Deep Canyon Valley Under the Flight Path (car flies airborne over this 460m gap!)
    //    Requires >= 345.5 km/h (Top Speed - 30 km/h) to clear the landing lip at z = 2830!
    [0, 18.0, 2510],
    [0, 14.0, 2680],

    // 4. High Plateau Landing & Long Sweeping Downhill (y = 68m -> 0m)
    [0, 68.0, 2830],
    [0, 65.0, 3080],
    [0, 54.0, 3450],
    [45, 38.0, 3850],
    [160, 22.0, 4200],
    [340, 10.0, 4350],

    // 5. High-Speed Banked Desert Bowl Return Loop back to Salt Flats
    [520, 4.0, 4150],
    [620, 1.0, 3600],
    [620, 0.0, 2600],
    [620, 0.0, 1400],
    [620, 0.0, 200],
    [520, 0.0, -450],
    [280, 0.0, -680],
    [60, 0.0, -560],
  ],
  bankingPoints: [
    { s: 0.48, angle: -0.14, span: 0.07 },
    { s: 0.88, angle: -0.16, span: 0.08 },
  ],
};

