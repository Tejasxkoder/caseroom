/** Small localStorage helpers — everything is optional and failure-safe. */

export interface CaseBest {
  stars: number;
  xp: number;
}

export type Progress = Record<string, CaseBest>;

const KEYS = {
  progress: 'caseroom.progress',
  theme: 'caseroom.theme',
  sound: 'caseroom.sound',
  name: 'caseroom.name',
} as const;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be blocked — the game still works */
  }
}

export const loadProgress = (): Progress => read<Progress>(KEYS.progress) ?? {};
export const saveProgress = (p: Progress): void => write(KEYS.progress, p);

export const loadTheme = (): 'light' | 'dark' | null => {
  const t = read<string>(KEYS.theme);
  return t === 'light' || t === 'dark' ? t : null;
};
export const saveTheme = (t: 'light' | 'dark'): void => write(KEYS.theme, t);

export const loadSound = (): boolean => read<boolean>(KEYS.sound) ?? true;
export const saveSound = (on: boolean): void => write(KEYS.sound, on);

export const loadName = (): string => read<string>(KEYS.name) ?? '';
export const saveName = (name: string): void => write(KEYS.name, name);
