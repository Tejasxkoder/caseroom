import type { GameState } from '../src/game/engine';
import type { RoomPhase } from '../shared/protocol';

/** Versioned, JSON-safe representation of a live room used for cross-instance sync. */
export const SNAPSHOT_VERSION = 1;

export interface PlayerSnapshot {
  id: string;
  name: string;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  /** Private game state — stored server-side only, never shared with other players. */
  game: GameState;
}

export interface RoomSnapshot {
  version: typeof SNAPSHOT_VERSION;
  code: string;
  caseId: string;
  hostId: string;
  phase: RoomPhase;
  createdAt: number;
  log: string[];
  players: PlayerSnapshot[];
}

export function encodeSnapshot(snapshot: RoomSnapshot): string {
  return JSON.stringify(snapshot);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parsePlayer(raw: unknown): PlayerSnapshot | null {
  if (!isRecord(raw)) return null;
  const { id, name, ready, connected, disconnectedAt, game } = raw;
  if (typeof id !== 'string' || typeof name !== 'string') return null;
  if (typeof ready !== 'boolean' || typeof connected !== 'boolean') return null;
  if (disconnectedAt !== null && typeof disconnectedAt !== 'number') return null;
  if (!isRecord(game)) return null;
  return { id, name, ready, connected, disconnectedAt, game: game as unknown as GameState };
}

export function decodeSnapshot(raw: string | null | undefined): RoomSnapshot | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.version !== SNAPSHOT_VERSION) return null;

  const { code, caseId, hostId, phase, createdAt, log, players } = parsed;
  if (typeof code !== 'string' || typeof caseId !== 'string' || typeof hostId !== 'string') return null;
  if (phase !== 'waiting' && phase !== 'started') return null;
  if (typeof createdAt !== 'number' || !Array.isArray(log) || !Array.isArray(players)) return null;
  if (!log.every((line): line is string => typeof line === 'string')) return null;

  const parsedPlayers: PlayerSnapshot[] = [];
  for (const rawPlayer of players) {
    const player = parsePlayer(rawPlayer);
    if (!player) return null;
    parsedPlayers.push(player);
  }

  return {
    version: SNAPSHOT_VERSION,
    code,
    caseId,
    hostId,
    phase,
    createdAt,
    log,
    players: parsedPlayers,
  };
}
