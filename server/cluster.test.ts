import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/engine';
import { createMemoryCluster, type ClusterEvent } from './cluster';
import type { RoomSnapshot } from './snapshot';

const PID_A = 'player-aaaa-1111';

function roomSnapshot(): RoomSnapshot {
  return {
    version: 1,
    code: 'KX7Q-2M',
    caseId: 'wedding',
    hostId: PID_A,
    phase: 'waiting',
    createdAt: 1_700_000_000_000,
    log: ['Aarav created the room'],
    players: [
      {
        id: PID_A,
        name: 'Aarav',
        ready: true,
        connected: true,
        disconnectedAt: null,
        game: createGame('wedding'),
      },
    ],
  };
}

describe('in-memory room cluster', () => {
  it('stores, loads and deletes room snapshots', async () => {
    const cluster = createMemoryCluster();
    try {
      const snapshot = roomSnapshot();
      await cluster.saveRoom(snapshot);
      expect(await cluster.loadRoom(snapshot.code)).toEqual(snapshot);
      expect(await cluster.loadRoom('ZZZZ-ZZ')).toBeNull();

      await cluster.deleteRoom(snapshot.code);
      expect(await cluster.loadRoom(snapshot.code)).toBeNull();
    } finally {
      await cluster.close();
    }
  });

  it('delivers change events to subscribers until they unsubscribe', async () => {
    const cluster = createMemoryCluster();
    try {
      const seen: ClusterEvent[] = [];
      const handler = (event: ClusterEvent) => seen.push(event);
      await cluster.subscribe(handler);

      const first: ClusterEvent = { origin: 'a', type: 'room:changed', code: 'KX7Q-2M' };
      await cluster.publish(first);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(seen).toEqual([first]);

      cluster.unsubscribe(handler);
      await cluster.publish({ origin: 'b', type: 'room:deleted', code: 'KX7Q-2M' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(seen).toEqual([first]);
    } finally {
      await cluster.close();
    }
  });
});
