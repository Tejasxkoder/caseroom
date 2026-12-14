import type { Face, FaceStyle } from './types';

/**
 * Code-drawn suspect portraits — no image files.
 * Paths are authored in a 64×64 viewBox and rendered by <Avatar />.
 */
export const HAIR_PATHS: Record<FaceStyle, string> = {
  short: 'M18 28c0-11 6-17 14-17s14 6 14 17c-3-6-8-8-14-8s-11 2-14 8z',
  long: 'M15 48c-2-25 5-37 17-37s19 12 17 37l-6-2c3-9 2-17 0-21-6 1-14-1-18-6-2 5-4 7-4 12 0 5 0 10 1 15z',
  bun: 'M18 28c0-10 6-15 14-15s14 5 14 15c-4-7-9-9-14-9s-10 2-14 9zM25 11a7 6 0 1 1 14 0a7 6 0 1 1-14 0z',
  sides: 'M18 33c-2-7 0-12 4-15-1 5-1 9-1 15zM46 33c2-7 0-12-4-15 1 5 1 9 1 15z',
  spiky: 'M18 28V15l6 3 3-8 5 6 7-6 1 8h7l-1 10c-3-6-8-8-14-8s-11 2-14 8z',
  cap: 'M17 23c0-9 7-14 15-14s15 5 15 14zM17 21h37v5H17z',
};

export const STACHE_PATH = 'M25 36c2-3 5-3 7-1 2-2 5-2 7 1-2 1-5 1-7 0-2 1-5 1-7 0z';
export const GLASSES_PATH = 'M21 28a5 5 0 1 0 10 0a5 5 0 1 0-10 0M33 28a5 5 0 1 0 10 0a5 5 0 1 0-10 0M31 28h2';

const face = (
  bg: string,
  shirt: string,
  skin: string,
  hairStyle: FaceStyle,
  hairColor: string,
  stache: boolean,
  glasses: boolean,
): Face => ({ bg, shirt, skin, hairStyle, hairColor, stache, glasses });

export const FACES: Record<string, Face> = {
  pinky: face('#F2D6C6', '#A8466A', '#C98B63', 'long', '#2B1B12', false, false),
  gupta: face('#D6DFCB', '#C99A35', '#B87B52', 'sides', '#8E8E88', true, true),
  bunty: face('#E8D6A6', '#3E6A7D', '#BD8159', 'spiky', '#1F1712', false, false),
  vikram: face('#CBDEDD', '#33333A', '#C99370', 'short', '#2A201A', false, true),
  rohan: face('#EBD8BE', '#566838', '#A86F49', 'spiky', '#1D1410', true, false),
  sneha: face('#F0DBC6', '#72498A', '#CE9570', 'bun', '#231813', false, true),
  mishra: face('#E0D0AE', '#6B5A45', '#A66D47', 'sides', '#5F5C55', true, false),
  faizan: face('#D3E0E6', '#35557A', '#BA7F57', 'short', '#17100D', false, true),
  aditya: face('#E8DDB4', '#9C3D32', '#C38A60', 'spiky', '#2D1E12', false, false),
  kabir: face('#D3D7DD', '#3B4252', '#A97049', 'cap', '#2F3646', true, false),
  meera: face('#EDD5CA', '#2F5D55', '#CB946F', 'bun', '#3A2A22', false, false),
  arjun: face('#D9DEC9', '#8A6A3B', '#B47A53', 'short', '#20140E', false, false),
  sonu: face('#D8CCE8', '#24242F', '#B87B52', 'spiky', '#4A2C14', false, true),
  priya: face('#CFE0D4', '#C0623A', '#BD8159', 'long', '#1C120C', false, true),
  kunal: face('#E6D3D3', '#4A6A4A', '#C98B63', 'cap', '#33415C', false, false),
  ishaan: face('#DAD2C4', '#2C2C34', '#C99370', 'sides', '#B9B7B0', true, false),
};

export function faceOf(suspectId: string): Face {
  return FACES[suspectId] ?? FACES.pinky;
}
