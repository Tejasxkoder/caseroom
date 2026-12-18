import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/engine';
import { decodeSnapshot, encodeSnapshot, SNAPSHOT_VERSION, type RoomSnapshot } from './snapshot';

function sampleSnapshot(): RoomSnapshot {
  return {
    version: SNAPSHOT_VERSION,
    code: 'KX7Q-2M',
    caseId: 'wedding',
    hostId: 'player-aaaa-1111',
    phase: 'started',
    createdAt: 1_700_000_000_000,
    log: ['Aarav created the room'],
    players: [
      {
        id: 'player-aaaa-1111',
        name: 'Aarav',
        ready: true,
        connected: true,
        disconnectedAt: null,
        game: createGame('wedding'),
      },
    ],
  };
}

describe('room snapshots', () => {
  it('round-trips a room snapshot through JSON', () => {
    const snapshot = sampleSnapshot();
    expect(decodeSnapshot(encodeSnapshot(snapshot))).toEqual(snapshot);
  });

  it('returns null for missing, malformed or wrong-version payloads', () => {
    expect(decodeSnapshot(null)).toBeNull();
    expect(decodeSnapshot(undefined)).toBeNull();
    expect(decodeSnapshot('not json')).toBeNull();
    expect(decodeSnapshot('[]')).toBeNull();
    expect(decodeSnapshot(JSON.stringify({ ...sampleSnapshot(), version: 99 }))).toBeNull();
    expect(decodeSnapshot(JSON.stringify({ ...sampleSnapshot(), phase: 'paused' }))).toBeNull();
  });

  it('rejects snapshots with a broken player entry', () => {
    const snapshot = sampleSnapshot();
    const broken = { ...snapshot, players: [{ ...snapshot.players[0], game: 'nope' }] };
    expect(decodeSnapshot(JSON.stringify(broken))).toBeNull();
    const badLog = { ...snapshot, log: [1, 2, 3] };
    expect(decodeSnapshot(JSON.stringify(badLog))).toBeNull();
  });
});
