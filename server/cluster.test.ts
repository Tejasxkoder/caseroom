import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createGame } from '../src/game/engine';
import type { ServerMessage } from '../shared/protocol';
import { createMemoryCluster, type ClusterEvent } from './cluster';
import { startCaseRoomServer, type CaseRoomServer } from './server';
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

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Minimal WebSocket test client with a pollable inbox. */
class TestClient {
  readonly ws: WebSocket;
  readonly inbox: ServerMessage[] = [];

  constructor(port: number) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.ws.on('message', (data) => {
      this.inbox.push(JSON.parse(data.toString()) as ServerMessage);
    });
  }

  async open(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', reject);
    });
    this.ws.on('error', () => {
      /* later socket errors are expected in disconnect tests */
    });
  }

  send(msg: unknown): void {
    this.ws.send(JSON.stringify(msg));
  }

  drain(): void {
    this.inbox.length = 0;
  }

  async waitFor<T extends ServerMessage['type']>(
    type: T,
    pred: (msg: Extract<ServerMessage, { type: T }>) => boolean = () => true,
    timeoutMs = 2000,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const idx = this.inbox.findIndex(
        (m) => m.type === type && pred(m as Extract<ServerMessage, { type: T }>),
      );
      if (idx >= 0) {
        const [msg] = this.inbox.splice(idx, 1);
        return msg as Extract<ServerMessage, { type: T }>;
      }
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for ${type}. Inbox: ${JSON.stringify(this.inbox.map((m) => m.type))}`);
      }
      await sleep(10);
    }
  }

  terminate(): void {
    this.ws.terminate();
  }

  close(): void {
    if (this.ws.readyState !== WebSocket.CLOSED) this.ws.close();
  }
}

describe('multi-instance rooms', () => {
  it('shares one live room across two server instances on a common cluster', async () => {
    const cluster = createMemoryCluster();
    let serverA: CaseRoomServer | null = null;
    let serverB: CaseRoomServer | null = null;
    const clients: TestClient[] = [];
    try {
      serverA = await startCaseRoomServer({ port: 0, host: '127.0.0.1', cluster });
      serverB = await startCaseRoomServer({ port: 0, host: '127.0.0.1', cluster });
      const aPort = serverA.port;
      const bPort = serverB.port;

      const a = new TestClient(aPort);
      clients.push(a);
      await a.open();
      a.send({ type: 'room:create', playerId: 'player-aaaa-1111', name: 'Aarav', caseId: 'wedding' });
      const created = (await a.waitFor('room:state')).room;
      await a.waitFor('game:state');

      // A detective joining through the other instance finds the room via the shared store.
      const b = new TestClient(bPort);
      clients.push(b);
      await b.open();
      b.send({ type: 'room:join', playerId: 'player-bbbb-2222', name: 'Riya', code: created.code });
      const joined = (await b.waitFor('room:state', (m) => m.youId === 'player-bbbb-2222')).room;
      expect(joined.players.map((p) => p.id).sort()).toEqual(['player-aaaa-1111', 'player-bbbb-2222']);
      await b.waitFor('game:state');
      await a.waitFor('room:state', (m) => m.room.players.length === 2);

      // Host controls on instance A reach the player connected to instance B.
      a.send({ type: 'room:start' });
      await a.waitFor('game:state', (m) => m.game.screen === 'brief');
      await b.waitFor('room:state', (m) => m.room.phase === 'started');
      await b.waitFor('game:state', (m) => m.game.screen === 'brief');

      a.send({ type: 'game:action', action: { type: 'startCase' } });
      await a.waitFor('game:state', (m) => m.game.screen === 'room');
      b.send({ type: 'game:action', action: { type: 'startCase' } });
      await b.waitFor('game:state', (m) => m.game.screen === 'room');

      // Private progress stays private, but is persisted for a reconnect on another instance.
      a.send({ type: 'game:action', action: { type: 'present', evidenceId: 'chat' } });
      const caughtGame = (await a.waitFor('game:state', (m) => m.game.caught.length === 1)).game;
      expect(caughtGame.caught).toHaveLength(1);
      await sleep(50);

      // Squad chat from instance B is applied to A's private game across instances.
      b.send({ type: 'chat:send', text: 'Found the golgappa tally!' });
      const chatOnA = (await a.waitFor('game:state', (m) => m.game.notes.at(-1)?.text === 'Found the golgappa tally!'))
        .game;
      expect(chatOnA.notes.at(-1)).toMatchObject({ who: 'Riya', mine: false });
      expect(chatOnA.caught).toHaveLength(1);

      // Drop A's socket; host passes to B. Rejoining on instance B restores A's private game.
      a.terminate();
      await b.waitFor(
        'room:state',
        (m) =>
          m.room.hostId === 'player-bbbb-2222' &&
          m.room.players.find((p) => p.id === 'player-aaaa-1111')?.connected === false,
      );

      const a2 = new TestClient(bPort);
      clients.push(a2);
      await a2.open();
      a2.send({ type: 'room:rejoin', playerId: 'player-aaaa-1111', code: created.code });
      const rejoinRoom = await a2.waitFor('room:state');
      expect(rejoinRoom.youId).toBe('player-aaaa-1111');
      expect(rejoinRoom.room.hostId).toBe('player-bbbb-2222');
      expect(rejoinRoom.room.players.find((p) => p.id === 'player-aaaa-1111')?.connected).toBe(true);
      const restoredGame = (await a2.waitFor('game:state')).game;
      expect(restoredGame.screen).toBe('room');
      expect(restoredGame.caught).toHaveLength(1);
      expect(restoredGame.notes.at(-1)?.text).toBe('Found the golgappa tally!');
      await b.waitFor('room:state', (m) => m.room.players.find((p) => p.id === 'player-aaaa-1111')?.connected === true);
    } finally {
      for (const client of clients) client.close();
      await serverA?.close();
      await serverB?.close();
      await cluster.close();
    }
  });
});
