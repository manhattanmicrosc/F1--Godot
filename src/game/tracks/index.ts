import { TrackDefinition } from '../types';
import { FUJI_TRACK } from './fuji';
import { INTERLAGOS_TRACK } from './interlagos';
import { MONACO_TRACK } from './monaco';
import { MONZA_TRACK } from './monza';
import { NORDSCHLEIFE_TRACK } from './nordschleife';
import { NURBURGRING_TRACK } from './nurburgring';
import { PROVING_GROUND_TRACK } from './proving_ground';
import { SILVERSTONE_TRACK } from './silverstone';
import { SPA_TRACK } from './spa';
import { SUZUKA_TRACK } from './suzuka';
import { SALT_FLATS_JUMP_TRACK } from './jump';

export const TRACKS: TrackDefinition[] = [
  PROVING_GROUND_TRACK,
  MONZA_TRACK,
  FUJI_TRACK,
  SILVERSTONE_TRACK,
  SPA_TRACK,
  NURBURGRING_TRACK,
  NORDSCHLEIFE_TRACK,
  MONACO_TRACK,
  SUZUKA_TRACK,
  INTERLAGOS_TRACK,
  SALT_FLATS_JUMP_TRACK,
];

export {
  PROVING_GROUND_TRACK,
  MONZA_TRACK,
  FUJI_TRACK,
  SILVERSTONE_TRACK,
  SPA_TRACK,
  NURBURGRING_TRACK,
  NORDSCHLEIFE_TRACK,
  MONACO_TRACK,
  SUZUKA_TRACK,
  INTERLAGOS_TRACK,
  SALT_FLATS_JUMP_TRACK,
};

export function getTrackById(id: string): TrackDefinition {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}
