import { TrackDefinition } from './types';

export const TRACKS: TrackDefinition[] = [
  {
    id: 'proving_ground',
    name: 'Redline Aero & Control Proving Ground',
    location: 'Testing Facility',
    country: 'LAB',
    lapsHint: 'Testing Ground',
    lengthMeters: 4820,
    width: 18.0,
    pitLaneStartS: 0.94,
    pitLaneEndS: 0.095,
    pitBoxS: 0.03,
    pitSide: -1,
    drsZones: [
      { detectionS: 0.01, startS: 0.04, endS: 0.44 },
      { detectionS: 0.52, startS: 0.55, endS: 0.90 },
    ],
    environmentType: 'sunset',
    skyTop: '#0b192c',
    skyHorizon: '#60a5fa',
    fogColor: '#4776b8',
    fogDensity: 0.00048,
    sunColor: '#fde68a',
    sunIntensity: 2.55,
    sunElevation: 26,
    sunAzimuth: 135,
    groundColor: '#1e293b',
    groundColorAlt: '#0f172a',
    kerbPrimary: '#e10600',
    kerbSecondary: '#facc15',
    ambientCool: '#7dd3fc',
    downforceLevel: 'Open Aero & Control Lab',
    description:
      'Open-air high-speed testing oval with two 1.8 km straights and wide sweeping parabolic turns for pure top-speed and setup telemetry.',
    asphaltTone: '#252932',
    bestLapRef: 60,
    controlPoints: [
      [0, 0.0, -320],
      [0, 0.0, 220],
      [0, 0.0, 900],
      [0, 0.0, 1580],
      [75, 0.0, 1800],
      [180, 0.0, 1860],
      [285, 0.0, 1780],
      [340, 0.0, 1520],
      [340, 0.0, 900],
      [340, 0.0, 220],
      [340, 0.0, -40],
      [280, 0.0, -280],
      [160, 0.0, -380],
      [45, 0.0, -360],
    ],
  },
  {
    id: 'monza',
    name: 'Autodromo Nazionale Monza',
    location: 'Monza, Italy',
    country: 'ITA',
    lapsHint: '53 Laps GP',
    lengthMeters: 5793,
    width: 14.5,
    pitLaneStartS: 0.885,
    pitLaneEndS: 0.085,
    pitBoxS: 0.982,
    pitSide: -1,
    drsZones: [
      { detectionS: 0.90, startS: 0.955, endS: 0.142 },
      { detectionS: 0.45, startS: 0.515, endS: 0.67 },
    ],
    environmentType: 'forest',
    skyTop: '#24589c',
    skyHorizon: '#cfe2f4',
    fogColor: '#c9daec',
    fogDensity: 0.00072,
    sunColor: '#fff2d8',
    sunIntensity: 2.35,
    sunElevation: 42,
    sunAzimuth: 135,
    groundColor: '#3f6a34',
    groundColorAlt: '#335829',
    kerbPrimary: '#d62828',
    kerbSecondary: '#f1f5f9',
    ambientCool: '#9ec0e8',
    downforceLevel: 'Low Drag',
    description:
      'Temple of Speed. Main straight into Variante del Rettifilo, Curva Grande, Variante della Roggia, Lesmos, Ascari chicane, and Parabolica.',
    asphaltTone: '#2f3237',
    bestLapRef: 74,
    controlPoints: [
      [0, 0.0, -260],    // Main straight
      [0, 0.0, 40],
      [0, 0.2, 265],     // Braking for Turn 1
      [14, 0.5, 298],    // Rettifilo right
      [6, 0.8, 326],     // Rettifilo left
      [35, 1.4, 395],    // Curva Grande entry
      [125, 2.2, 452],   // Curva Grande apex
      [238, 2.8, 438],   // Approach to Roggia
      [256, 3.1, 404],   // Variante della Roggia left
      [288, 3.0, 396],   // Roggia right
      [346, 3.6, 336],   // Lesmo 1
      [348, 3.8, 248],   // Lesmo 2
      [304, 2.4, 155],   // Serraglio straight
      [272, 1.0, 45],
      [266, 0.4, -85],   // Braking for Ascari
      [240, 0.2, -135],  // Ascari left
      [262, 0.2, -185],  // Ascari right
      [234, 0.1, -245],  // Ascari exit left
      [204, 0.0, -395],  // Back straight to Parabolica
      [145, 0.3, -468],  // Parabolica entry
      [52, 0.2, -455],   // Parabolica apex
      [8, 0.0, -365],    // Parabolica exit
    ],
    bankingPoints: [
      { s: 0.22, angle: -0.048 },
      { s: 0.86, angle: -0.068 },
    ],
  },
  {
    id: 'silverstone',
    name: 'Silverstone Circuit',
    location: 'Northamptonshire, UK',
    country: 'GBR',
    lapsHint: '52 Laps GP',
    lengthMeters: 5891,
    width: 15.5,
    pitLaneStartS: 0.945,
    pitLaneEndS: 0.095,
    pitBoxS: 0.03,
    pitSide: -1,
    drsZones: [
      { detectionS: 0.34, startS: 0.41, endS: 0.56 },
      { detectionS: 0.82, startS: 0.90, endS: 0.09 },
    ],
    environmentType: 'airfield',
    skyTop: '#3e6d9e',
    skyHorizon: '#d9e3ec',
    fogColor: '#d0dbe4',
    fogDensity: 0.0008,
    sunColor: '#fff6e4',
    sunIntensity: 2.1,
    sunElevation: 36,
    sunAzimuth: 215,
    groundColor: '#4c7538',
    groundColorAlt: '#3e622d',
    kerbPrimary: '#111827',
    kerbSecondary: '#f1f5f9',
    ambientCool: '#b2c8dc',
    downforceLevel: 'High Aero',
    description:
      'High-speed British airfield circuit. Abbey, Farm, Village, The Loop, Wellington Straight, Brooklands, Luffield, Copse, and Maggotts-Becketts-Chapel.',
    asphaltTone: '#32353b',
    bestLapRef: 78,
    controlPoints: [
      [0, 0.0, -250],    // Hamilton Straight
      [0, 0.2, 20],
      [18, 0.6, 165],    // Abbey (fast right)
      [52, 1.0, 245],    // Farm curve
      [96, 1.2, 272],    // Village (right)
      [112, 0.9, 338],   // The Loop (tight left)
      [62, 0.5, 388],    // Aintree
      [135, 0.8, 436],   // Wellington Straight
      [268, 1.2, 438],   // Brooklands (left)
      [332, 1.6, 396],   // Luffield (long right)
      [376, 2.0, 326],   // Woodcote
      [388, 2.4, 205],   // Old pit straight -> Copse
      [346, 3.1, 95],    // Maggotts
      [388, 3.5, 28],    // Becketts
      [332, 3.0, -38],   // Chapel
      [352, 2.2, -145],  // Hangar Straight
      [298, 1.2, -245],  // Stowe
      [226, 0.6, -342],  // Vale
      [152, 0.2, -394],  // Club
      [82, 0.0, -372],
      [18, 0.0, -328],
    ],
    bankingPoints: [
      { s: 0.48, angle: -0.045 },
      { s: 0.62, angle: -0.038 },
      { s: 0.78, angle: -0.042 },
    ],
  },
  {
    id: 'spa',
    name: 'Circuit de Spa-Francorchamps',
    location: 'Stavelot, Belgium',
    country: 'BEL',
    lapsHint: '44 Laps GP',
    lengthMeters: 7004,
    width: 14.5,
    pitLaneStartS: 0.89,
    pitLaneEndS: 0.075,
    pitBoxS: 0.982,
    pitSide: -1,
    drsZones: [
      { detectionS: 0.14, startS: 0.20, endS: 0.36 },
      { detectionS: 0.88, startS: 0.94, endS: 0.06 },
    ],
    environmentType: 'forest',
    skyTop: '#2d588a',
    skyHorizon: '#c8d9e8',
    fogColor: '#c2d4e4',
    fogDensity: 0.00078,
    sunColor: '#fff5e0',
    sunIntensity: 2.2,
    sunElevation: 38,
    sunAzimuth: 165,
    groundColor: '#365e2e',
    groundColorAlt: '#2a4a24',
    kerbPrimary: '#e10600',
    kerbSecondary: '#facc15',
    ambientCool: '#9bb8d8',
    downforceLevel: 'Low-Med Drag',
    description:
      'Authentic Ardennes elevation: La Source hairpin, steep plunge to Eau Rouge, 26m climb up Raidillon to Kemmel Straight, Les Combes, Pouhon, and Blanchimont.',
    asphaltTone: '#2c2f35',
    bestLapRef: 96,
    controlPoints: [
      [0, 6.0, -240],    // Main straight
      [0, 5.2, -45],
      [0, 4.5, 95],      // La Source hairpin entry
      [32, 4.0, 128],    // La Source apex
      [44, 0.5, 42],     // Plunge down toward Eau Rouge
      [56, -2.5, -45],   // Eau Rouge compression bottom
      [82, 8.5, -140],   // Steep climb up Raidillon
      [122, 18.5, -255], // Top of Raidillon -> Kemmel Straight
      [172, 23.5, -405], // Kemmel Straight crest
      [218, 24.0, -475], // Les Combes right
      [246, 22.8, -452], // Les Combes left
      [295, 19.5, -460], // Malmedy
      [332, 15.0, -415], // Rivage / Bruxelles hairpin
      [294, 12.2, -355], // Speaker's Corner
      [358, 8.5, -295],  // Double-left Pouhon
      [398, 6.5, -210],  // Fagnes chicane
      [366, 5.4, -135],  // Campus / Stavelot
      [405, 4.5, -55],   // Paul Frère
      [382, 3.8, 35],    // Blanchimont 1
      [308, 3.5, 102],   // Blanchimont 2
      [210, 4.2, 140],   // Bus Stop chicane entry
      [112, 5.0, 148],   // Bus Stop right-left
      [44, 5.5, 125],
      [14, 5.8, 82],
      [4, 6.0, -110],
    ],
    bankingPoints: [
      { s: 0.13, angle: -0.055 },
      { s: 0.56, angle: -0.062 },
      { s: 0.82, angle: -0.045 },
    ],
  },
  {
    id: 'nurburgring',
    name: 'Nürburgring GP-Strecke',
    location: 'Nürburg, Germany',
    country: 'GER',
    lapsHint: '60 Laps GP',
    lengthMeters: 5148,
    width: 14.0,
    pitLaneStartS: 0.945,
    pitLaneEndS: 0.095,
    pitBoxS: 0.03,
    pitSide: -1,
    drsZones: [
      { detectionS: 0.87, startS: 0.935, endS: 0.085 },
      { detectionS: 0.64, startS: 0.70, endS: 0.82 },
    ],
    environmentType: 'forest',
    skyTop: '#2b5482',
    skyHorizon: '#cbdbe8',
    fogColor: '#c3d3e2',
    fogDensity: 0.00078,
    sunColor: '#fff4de',
    sunIntensity: 2.2,
    sunElevation: 35,
    sunAzimuth: 185,
    groundColor: '#355c2d',
    groundColorAlt: '#284722',
    kerbPrimary: '#dc2626',
    kerbSecondary: '#f8fafc',
    ambientCool: '#9bb6d6',
    downforceLevel: 'Med-High Aero',
    description:
      'Eifel mountain circuit. Castrol-S, technical Mercedes Arena, steep downhill run to Dunlop hairpin, Schumacher-S, and NGK chicane.',
    asphaltTone: '#2c2f34',
    bestLapRef: 76,
    controlPoints: [
      [0, 6.5, -225],
      [0, 7.2, -40],
      [0, 7.8, 135],
      [26, 7.4, 175],
      [12, 6.5, 215],
      [48, 5.2, 255],
      [96, 4.2, 232],
      [78, 3.4, 185],
      [118, 2.2, 152],
      [182, -1.8, 195],
      [245, -6.2, 255],
      [302, -8.5, 235],
      [322, -8.8, 182],
      [272, -6.4, 132],
      [285, -2.5, 35],
      [252, 1.2, -45],
      [268, 4.0, -135],
      [232, 5.8, -225],
      [165, 6.4, -285],
      [95, 6.8, -325],
      [68, 6.8, -295],
      [44, 6.6, -322],
      [14, 6.5, -292],
    ],
    bankingPoints: [
      { s: 0.44, angle: -0.052 },
      { s: 0.60, angle: 0.044 },
      { s: 0.91, angle: -0.048 },
    ],
  },
  {
    id: 'nordschleife',
    name: 'Nürburgring Nordschleife 24h',
    location: 'Eifel Mountains, Germany',
    country: 'GER',
    lapsHint: 'Endurance GP',
    lengthMeters: 25378,
    width: 12.6,
    pitLaneStartS: 0.988,
    pitLaneEndS: 0.044,
    pitBoxS: 0.012,
    pitSide: -1,
    drsZones: [
      { detectionS: 0.84, startS: 0.875, endS: 0.945 },
Use code with caution.
{ detectionS: 0.96, startS: 0.985, endS: 0.035 },
],
environmentType: 'forest',
skyTop: '#264d7a',
skyHorizon: '#c5d6e4',
fogColor: '#bfd0df',
fogDensity: 0.00082,
sunColor: '#fff2d8',
sunIntensity: 2.2,
sunElevation: 33,
sunAzimuth: 195,
groundColor: '#2f5427',
groundColorAlt: '#23401d',
kerbPrimary: '#dc2626',
kerbSecondary: '#facc15',
ambientCool: '#95b2d2',
downforceLevel: 'Balanced Endurance',
description:
'The Green Hell (24h Combined): GP Arena linked to Flugplatz, Fuchsröhre, Adenauer Forst, banked Karussell, Hohe Acht climb, and Döttinger Höhe.',
asphaltTone: '#2a2d32',
bestLapRef: 315,
controlPoints: [
[0, 6.0, -230],
[0, 6.8, -20],
[0, 7.5, 145],
[28, 7.0, 185],
[14, 5.8, 228],
[54, 4.2, 272],
[108, 3.2, 245],
[88, 2.2, 192],
[135, 1.4, 155],
[215, -2.5, 210],
[285, -5.0, 295],
[255, -6.8, 395],
[310, -3.5, 510],
[295, 3.2, 645],
[235, 5.0, 765],
[145, 1.5, 885],
[45, -6.5, 965],
[-35, -13.5, 915],
[-95, -18.0, 815],
[-155, -12.0, 710],
[-215, -9.0, 745],
[-265, -11.0, 675],
[-335, -15.0, 575],
[-395, -17.5, 465],
[-455, -20.0, 345],
[-515, -10.5, 235],
[-565, 3.0, 115],
[-595, 18.0, -25],
[-555, 25.0, -125],
[-615, 31.0, -215],
[-565, 39.0, -335],
[-475, 33.0, -425],
[-395, 25.0, -495],
[-310, 18.0, -555],
[-225, 13.5, -615],
[-135, 9.5, -645],
[-55, 8.0, -595],
[-25, 7.5, -515],
[-18, 7.0, -385],
[-14, 6.5, -295],
[-42, 6.2, -265],
[-12, 6.0, -255],
],
bankingPoints: [
{ s: 0.65, angle: -0.14 },
{ s: 0.81, angle: -0.09 },
{ s: 0.36, angle: -0.05 },
],
},
{
id: 'monaco',
name: 'Circuit de Monaco',
location: 'Monte Carlo',
country: 'MON',
lapsHint: '78 Laps GP',
lengthMeters: 3337,
width: 11.4,
pitLaneStartS: 0.92,
pitLaneEndS: 0.09,
pitBoxS: 0.004,
pitSide: 1,
drsZones: [{ detectionS: 0.87, startS: 0.94, endS: 0.14 }],
environmentType: 'harbour',
skyTop: '#1e69b5',
skyHorizon: '#b9dff8',
fogColor: '#b7dcf5',
fogDensity: 0.00068,
sunColor: '#fff5dc',
sunIntensity: 2.5,
sunElevation: 50,
sunAzimuth: 155,
groundColor: '#8d969d',
groundColorAlt: '#778189',
kerbPrimary: '#e10600',
kerbSecondary: '#ffffff',
ambientCool: '#8cc0ec',
downforceLevel: 'Max Grip',
description:
'Authentic Monte Carlo street circuit: Sainte-Dévote climb up Beau Rivage to Casino Square, Mirabeau, Fairmont Hairpin, Portier, harbour chicane, and Rascasse.',
asphaltTone: '#2c3035',
bestLapRef: 68,
controlPoints: [
[0, 0.6, -180],    // Boulevard Albert 1er
[0, 1.0, -20],
[0, 2.0, 128],     // Sainte-Dévote
[32, 6.5, 208],    // Beau Rivage uphill
[82, 13.5, 285],   // Massenet
[152, 16.0, 310],  // Casino Square
[214, 13.2, 265],  // Mirabeau Haute
[262, 8.8, 236],   // Fairmont Hairpin entry
[296, 6.2, 284],   // Fairmont Hairpin apex
[252, 3.8, 326],   // Mirabeau Bas
[226, 2.4, 288],   // Portier
[265, 1.2, 195],   // Tunnel sweep
[260, 0.9, 45],    // Nouvelle Chicane
[245, 0.7, -95],   // Tabac
[205, 0.7, -116],  // Louis Chiron
[216, 0.7, -172],  // Swimming Pool exit
[172, 0.6, -245],  // La Rascasse
[135, 0.6, -230],
[112, 0.6, -288],  // Anthony Noghès
[55, 0.6, -275],
[12, 0.6, -235],
],
bankingPoints: [
{ s: 0.25, angle: -0.035 },
{ s: 0.72, angle: -0.04 },
],
},
{
id: 'suzuka',
name: 'Suzuka International Circuit',
location: 'Mie, Japan',
country: 'JPN',
lapsHint: '53 Laps GP',
lengthMeters: 5807,
width: 14.0,
pitLaneStartS: 0.945,
pitLaneEndS: 0.095,
pitBoxS: 0.03,
pitSide: -1,
drsZones: [
{ detectionS: 0.89, startS: 0.95, endS: 0.13 },
{ detectionS: 0.62, startS: 0.68, endS: 0.81 },
],
environmentType: 'sunset',
skyTop: '#2b406c',
skyHorizon: '#f2b886',
fogColor: '#e4b389',
fogDensity: 0.00074,
sunColor: '#ffcb88',
sunIntensity: 2.3,
sunElevation: 19,
sunAzimuth: 248,
groundColor: '#3f5a2c',
groundColorAlt: '#334824',
kerbPrimary: '#dc2626',
kerbSecondary: '#f8fafc',
ambientCool: '#8ca1c6',
downforceLevel: 'Balanced',
description:
'Suzuka figure-8 layout: Turn 1-2, flowing S-Curves, Dunlop climbing into Degner 1 & 2, underpass to Hairpin, Spoon Curve, and 130R into Casio Triangle.',
asphaltTone: '#2f3136',
bestLapRef: 79,
controlPoints: [
[0, 1.5, -235],    // Downhill main straight
[0, 0.6, -20],
[0, 0.8, 155],     // Turn 1-2
[48, 2.2, 250],    // S-Curves 1
[120, 3.6, 265],   // S-Curves 2
[135, 5.2, 330],   // S-Curves 3
[92, 6.5, 382],    // Dunlop Curve
[148, 7.2, 430],   // Degner 1
[230, 7.8, 410],   // Degner 2
[272, 6.5, 345],   // Underpass approach
[298, 3.5, 230],   // Hairpin entry
[338, 2.8, 165],   // Hairpin apex
[300, 3.2, 100],   // 200R sweep
[355, 4.5, 10],    // Spoon Curve entry
[335, 4.8, -135],  // Spoon Curve exit
[275, 6.8, -255],  // Back straight over crossover bridge
[215, 7.6, -320],  // Crossover bridge peak
[158, 4.2, -370],  // 130R entry
[92, 2.2, -395],   // 130R apex
[85, 1.8, -335],   // Casio Triangle chicane
[45, 1.6, -328],
[12, 1.5, -290],
],
bankingPoints: [
{ s: 0.72, angle: -0.055 },
{ s: 0.84, angle: 0.048 },
{ s: 0.18, angle: -0.035 },
],
},
{
id: 'interlagos',
name: 'Autódromo José Carlos Pace',
location: 'São Paulo, Brazil',
country: 'BRA',
lapsHint: '71 Laps GP',
lengthMeters: 4309,
width: 13.8,
pitLaneStartS: 0.94,
pitLaneEndS: 0.095,
pitBoxS: 0.03,
pitSide: -1,
drsZones: [
{ detectionS: 0.86, startS: 0.92, endS: 0.08 },
{ detectionS: 0.18, startS: 0.23, endS: 0.37 },
],
environmentType: 'sunset',
skyTop: '#24528c',
skyHorizon: '#e6c59c',
fogColor: '#d9be9c',
fogDensity: 0.00072,
sunColor: '#ffe0a8',
sunIntensity: 2.4,
sunElevation: 28,
sunAzimuth: 295,
groundColor: '#3f6832',
groundColorAlt: '#315226',
kerbPrimary: '#16a34a',
kerbSecondary: '#facc15',
ambientCool: '#96b4d8',
downforceLevel: 'Med-High Aero',
description:
'Interlagos anti-clockwise circuit: steep drop through Senna S, Curva do Sol, Reta Oposta, Descida do Lago, Ferradura, Pinheirinho, Bico de Pato, and Junção climb.',
asphaltTone: '#2e3136',

    bestLapRef: 69,
    controlPoints: [
      [0, 7.2, -210],    // Main straight (Arquibancadas climb)
      [0, 9.2, -45],     // Pit straight crest
      [0, 10.4, 115],    // Braking into Senna S
      [26, 6.2, 165],    // Senna S entry (left)
      [12, 3.0, 215],    // Senna S apex (right)
      [48, 1.6, 275],    // Curva do Sol
      [125, 1.2, 315],   // Reta Oposta entry
      [235, 1.0, 305],   // Reta Oposta mid
      [295, 0.5, 255],   // Descida do Lago (left)
      [285, 0.4, 185],   // Descida do Lago exit
      [235, 1.0, 115],   // Ferradura
      [265, 1.6, 35],    // Laranjinha
      [235, 2.0, -35],   // Pinheirinho
      [175, 2.2, -25],   // Bico de Pato entry
      [155, 2.4, -95],   // Bico de Pato hairpin
      [205, 2.8, -155],  // Mergulho
      [165, 2.2, -235],  // Junção (sharp left onto climb)
      [85, 4.4, -265],   // Subida dos Boxes climb
      [22, 6.0, -245],
    ],
    bankingPoints: [
      { s: 0.14, angle: -0.05 },
      { s: 0.92, angle: -0.055 },
    ],
  },
];

export function getTrackById(id: string): TrackDefinition {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}

