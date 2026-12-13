import type { CaseFile } from '../types';
import { WEDDING } from './wedding';
import { PUSH } from './push';
import { MAGGI } from './maggi';
import { GALLERY } from './gallery';

/** Play order = difficulty ramp. */
export const CASES: CaseFile[] = [WEDDING, PUSH, MAGGI, GALLERY];

export const DEFAULT_CASE_ID = CASES[0].id;

export function getCase(id: string): CaseFile {
  return CASES.find((c) => c.id === id) ?? CASES[0];
}
