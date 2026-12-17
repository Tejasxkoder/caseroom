import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import {
  MAX_CHAT_LENGTH,
  ROOM_CODE_PATTERN,
  type RoomView,
  type ServerMessage,
} from '../shared/protocol';
import type { GameState } from '../src/game/engine';
import {
  DISCONNECT_TTL_MS,
  EMPTY_ROOM_TTL_MS,
  RoomManager,
  type Client,
} from './rooms';
import { startCaseRoomServer, type CaseRoomServer } from './server';

const PID_A = 'player-aaaa-1111';
const PID_B = 'player-bbbb-2222';
const PID_C = 'player-cccc-3333';
const PID_D = 'player-dddd-4444';
const PID_E = 'player-eeee-5555';
const WEDDING = 'wedding';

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
    this.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }

  drain(): void {
    this.inbox.length = 0;
  }

  messages(): ServerMessage[] {
    return [...this.inbox];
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
    if (this.ws.readyState === WebSocket.CLOSED) return;
    this.ws.close();
  }
}

async function createRoom(server: CaseRoomServer, playerId: string, name: string, caseId = WEDDING) {
  const client = new TestClient(server.port);
  await client.open();
  client.send({ type: 'room:create', playerId, name, caseId });
  const room = (await client.waitFor('room:state')).room;
  const game = (await client.waitFor('game:state')).game;
  return { client, room, game };
}

async function joinRoom(server: CaseRoomServer, playerId: string, name: string, code: string) {
  const client = new TestClient(server.port);
  await client.open();
  client.send({ type: 'room:join', playerId, name, code });
  const room = (await client.waitFor('room:state', (m) => m.youId === playerId)).room;
  const game = (await client.waitFor('game:state')).game;
  return { client, room, game };
}

describe('live room server', () => {
  it('keeps each player’s game private while sharing room metadata and squad chat', async () => {
    const server = await startCaseRoomServer({ port: 0, host: '127.0.0.1' });
    const opened: TestClient[] = [];
    try {
      /* ---- create + join ---- */
      const a = await createRoom(server, PID_A, 'Aarav', WEDDING);
      opened.push(a.client);
      expect(a.room.code).toMatch(ROOM_CODE_PATTERN);
      expect(a.room.phase).toBe('waiting');
      expect(a.room.players).toHaveLength(1);
      expect(a.room.players[0]).toMatchObject({ id: PID_A, name: 'Aarav', host: true, ready: true, connected: true });
      expect(a.game.screen).toBe('party');
      expect(a.game.caseId).toBe(WEDDING);

      const b = await joinRoom(server, PID_B, 'Riya', a.room.code);
      opened.push(b.client);
      expect(b.room.players).toHaveLength(2);
      expect(b.room.hostId).toBe(PID_A);
      expect(b.room.players.find((p) => p.id === PID_B)).toMatchObject({ host: false, ready: false });
      expect(b.game.screen).toBe('party');
      await a.client.waitFor('room:state', (m) => m.room.players.length === 2);

      /* ---- room controls ---- */
      b.client.send({ type: 'room:start' });
      expect((await b.client.waitFor('error')).code).toBe('not-host');

      b.client.send({ type: 'room:ready' });
      await a.client.waitFor('room:state', (m) => m.room.players.find((p) => p.id === PID_B)?.ready === true);
      await b.client.waitFor('room:state', (m) => m.room.players.find((p) => p.id === PID_B)?.ready === true);

      a.client.send({ type: 'room:start' });
      await a.client.waitFor('room:state', (m) => m.room.phase === 'started');
      expect((await a.client.waitFor('game:state')).game.screen).toBe('brief');
      await b.client.waitFor('room:state', (m) => m.room.phase === 'started');
      expect((await b.client.waitFor('game:state')).game.screen).toBe('brief');

      // Gameplay actions are rejected until the player opens the briefing.
      b.client.send({ type: 'game:action', action: { type: 'ask', q: { id: 'p1', text: 'x', a: 'y' } } });
      expect((await b.client.waitFor('error')).code).toBe('invalid-action');

      /* ---- everyone opens the case on their own ---- */
      a.client.send({ type: 'game:action', action: { type: 'startCase' } });
      const aGame = (await a.client.waitFor('game:state')).game;
      b.client.send({ type: 'game:action', action: { type: 'startCase' } });
      const bGame = (await b.client.waitFor('game:state')).game;
      expect(aGame.screen).toBe('room');
      expect(aGame.started).toBe(true);
      expect(typeof aGame.startedAt).toBe('number');
      expect(bGame.screen).toBe('room');
      expect(bGame.started).toBe(true);

      /* ---- server-side validation: forged actions never touch state ---- */
      b.client.drain();
      b.client.send({ type: 'game:action', action: { type: 'selectSuspect', id: 'sonu' } }); // hidden before the twist
      expect((await b.client.waitFor('error')).code).toBe('invalid-action');
      b.client.send({ type: 'game:action', action: { type: 'addNote', note: { who: 'Riya', text: 'hack', time: '00:00' } } });
      expect((await b.client.waitFor('error')).code).toBe('invalid-action');
      b.client.send({ type: 'game:action', action: { type: 'chooseProof', id: 'valet' } }); // not found yet
      expect((await b.client.waitFor('error')).code).toBe('invalid-action');

      // A real question id works, but the server uses its own canonical question payload.
      b.client.send({ type: 'game:action', action: { type: 'ask', q: { id: 'p1', text: 'forged', a: 'forged' } } });
      const bAsked = (await b.client.waitFor('game:state')).game;
      expect(bAsked.asked).toContain('p1');
      expect(bAsked.left).toBe(19);
      const askedMsg = bAsked.extra.pinky?.[0];
      expect(askedMsg?.type === 'q' ? askedMsg.text : '').not.toBe('forged');
      expect(a.client.messages().filter((m) => m.type === 'game:state')).toHaveLength(0);

      /* ---- catching a lie is private to the player who caught it ---- */
      a.client.drain();
      b.client.drain();
      // Pinky's first lie is broken by the starting "chat" evidence.
      a.client.send({ type: 'game:action', action: { type: 'present', evidenceId: 'chat' } });
      const aAfterPresent = (await a.client.waitFor('game:state')).game;
      expect(aAfterPresent.caught).toHaveLength(1);
      expect(aAfterPresent.tab).toBe('goals');
      await sleep(100);
      expect(b.client.messages().filter((m) => m.type === 'game:state')).toHaveLength(0);
      expect(bGame.caught).toHaveLength(0);

      /* ---- squad chat is shared, authored by the server, and drives unread badges ---- */
      a.client.drain();
      b.client.drain();
      b.client.send({ type: 'chat:send', text: '  Found the golgappa tally!  ' });
      const aChat = (await a.client.waitFor('game:state')).game;
      const bChat = (await b.client.waitFor('game:state')).game;
      expect(bChat.notes.at(-1)).toMatchObject({ who: 'Riya', text: 'Found the golgappa tally!', mine: true });
      expect(aChat.notes.at(-1)).toMatchObject({ who: 'Riya', text: 'Found the golgappa tally!', mine: false });
      // A is still on the goals tab, so Riya's message is unread; the author's own note never is.
      expect(aChat.unread).toBe(1);
      expect(bChat.unread).toBe(0);

      // Long messages are clipped; empty ones are ignored.
      b.client.drain();
      a.client.drain();
      a.client.send({ type: 'chat:send', text: `${'x'.repeat(MAX_CHAT_LENGTH + 40)}` });
      const bLong = (await b.client.waitFor('game:state')).game;
      expect(bLong.notes.at(-1)?.text).toHaveLength(MAX_CHAT_LENGTH);
      expect(bLong.notes.at(-1)?.who).toBe('Aarav');
      const aLong = (await a.client.waitFor('game:state')).game;
      expect(aLong.unread).toBe(1); // own message did not bump it further

      b.client.drain();
      b.client.send({ type: 'chat:send', text: '   ' });
      await sleep(80);
      expect(b.client.messages().filter((m) => m.type === 'game:state')).toHaveLength(0);

      /* ---- late joiners start fresh and never see existing private state ---- */
      a.client.drain();
      b.client.drain();
      const c = await joinRoom(server, PID_C, 'Meera', a.room.code);
      opened.push(c.client);
      expect(c.room.phase).toBe('started');
      expect(c.room.players).toHaveLength(3);
      expect(c.game.screen).toBe('brief');
      expect(c.game.started).toBe(false);
      expect(c.game.caught).toHaveLength(0);
      await a.client.waitFor('room:state', (m) => m.room.players.length === 3);
      await b.client.waitFor('room:state', (m) => m.room.players.length === 3);
      await sleep(80);
      expect(a.client.messages().filter((m) => m.type === 'game:state')).toHaveLength(0);
      expect(b.client.messages().filter((m) => m.type === 'game:state')).toHaveLength(0);
    } finally {
      for (const c of opened) c.close();
      await server.close();
    }
  });

  it('restores a private game after reconnect and promotes a new host when the host leaves', async () => {
    const server = await startCaseRoomServer({ port: 0, host: '127.0.0.1' });
    const opened: TestClient[] = [];
    try {
      const a = await createRoom(server, PID_A, 'Aarav');
      opened.push(a.client);
      const b = await joinRoom(server, PID_B, 'Riya', a.room.code);
      opened.push(b.client);
      await a.client.waitFor('room:state', (m) => m.room.players.length === 2);

      a.client.send({ type: 'room:start' });
      await a.client.waitFor('game:state', (m) => m.game.screen === 'brief');
      await b.client.waitFor('game:state', (m) => m.game.screen === 'brief');
      a.client.send({ type: 'game:action', action: { type: 'startCase' } });
      await a.client.waitFor('game:state', (m) => m.game.screen === 'room');
      b.client.send({ type: 'game:action', action: { type: 'startCase' } });
      await b.client.waitFor('game:state', (m) => m.game.screen === 'room');
      a.client.send({ type: 'game:action', action: { type: 'present', evidenceId: 'chat' } });
      await a.client.waitFor('game:state', (m) => m.game.caught.length === 1);

      /* ---- abrupt disconnect: seat is held, host moves to the connected friend ---- */
      b.client.drain();
      a.client.terminate();
      const afterDrop = await b.client.waitFor(
        'room:state',
        (m) => m.room.hostId === PID_B && m.room.players.find((p) => p.id === PID_A)?.connected === false,
      );
      expect(afterDrop.room.players).toHaveLength(2);
      expect(afterDrop.room.players.find((p) => p.id === PID_B)).toMatchObject({ host: true, ready: true });

      /* ---- reconnect with the same player id restores the exact private game ---- */
      b.client.drain();
      const a2 = new TestClient(server.port);
      opened.push(a2);
      await a2.open();
      a2.send({ type: 'room:rejoin', playerId: PID_A, code: a.room.code });
      const rejoinRoom = await a2.waitFor('room:state');
      expect(rejoinRoom.youId).toBe(PID_A);
      expect(rejoinRoom.room.hostId).toBe(PID_B);
      expect(rejoinRoom.room.players.find((p) => p.id === PID_A)?.connected).toBe(true);
      const rejoinGame: GameState = (await a2.waitFor('game:state')).game;
      expect(rejoinGame.screen).toBe('room');
      expect(rejoinGame.started).toBe(true);
      expect(rejoinGame.caught).toHaveLength(1);
      expect(rejoinGame.asked).toHaveLength(0);
      await b.client.waitFor('room:state', (m) => m.room.players.find((p) => p.id === PID_A)?.connected === true);

      /* ---- host leaves: the remaining detective becomes host ---- */
      b.client.send({ type: 'room:leave' });
      const promoted = await a2.waitFor('room:state', (m) => m.room.players.length === 1);
      expect(promoted.room.hostId).toBe(PID_A);
      expect(promoted.room.players[0]).toMatchObject({ id: PID_A, host: true, ready: true });

      /* ---- last player leaves: room is deleted ---- */
      a2.send({ type: 'room:leave' });
      await sleep(80);
      expect(server.manager.stats.rooms).toBe(0);
    } finally {
      for (const c of opened) c.close();
      await server.close();
    }
  });

  it('validates room codes, names, capacity and host-only case selection', async () => {
    const server = await startCaseRoomServer({ port: 0, host: '127.0.0.1' });
    const opened: TestClient[] = [];
    try {
      const probe = new TestClient(server.port);
      opened.push(probe);
      await probe.open();
      probe.send('not json');
      expect((await probe.waitFor('error')).code).toBe('bad-message');
      probe.send({ type: 'room:create', playerId: PID_E, name: '   ', caseId: WEDDING });
      expect((await probe.waitFor('error')).code).toBe('bad-name');
      probe.send({ type: 'room:create', playerId: PID_E, name: 'Probe', caseId: 'nope' });
      expect((await probe.waitFor('error')).code).toBe('bad-case');
      probe.send({ type: 'room:join', playerId: PID_E, name: 'Probe', code: 'NOPE' });
      expect((await probe.waitFor('error')).code).toBe('bad-code');
      probe.send({ type: 'room:join', playerId: PID_E, name: 'Probe', code: 'ZZZZ-ZZ' });
      expect((await probe.waitFor('error')).code).toBe('room-not-found');
      probe.send({ type: 'room:ready' });
      expect((await probe.waitFor('error')).code).toBe('not-in-room');
      probe.close();

      const host = await createRoom(server, PID_A, 'Host', WEDDING);
      opened.push(host.client);
      const joined = [];
      const names = ['Riya', 'Meera', 'Kabir'];
      const ids = [PID_B, PID_C, PID_D];
      for (let i = 0; i < 3; i++) {
        joined.push(await joinRoom(server, ids[i], names[i], host.room.code));
        opened.push(joined[i].client);
      }
      const member = joined[0];

      // Fifth detective is turned away.
      const extra = new TestClient(server.port);
      opened.push(extra);
      await extra.open();
      extra.send({ type: 'room:join', playerId: PID_E, name: 'Extra', code: host.room.code });
      expect((await extra.waitFor('error')).code).toBe('room-full');

      // Only the host may change the case.
      member.client.send({ type: 'room:setCase', caseId: 'gallery' });
      expect((await member.client.waitFor('error')).code).toBe('not-host');

      host.client.drain();
      member.client.drain();
      host.client.send({ type: 'room:setCase', caseId: 'gallery' });
      const hostRoom: RoomView = (await host.client.waitFor('room:state', (m) => m.room.caseId === 'gallery')).room;
      expect(hostRoom.caseId).toBe('gallery');
      expect(hostRoom.players).toHaveLength(4);
      const hostGame = (await host.client.waitFor('game:state')).game;
      expect(hostGame.caseId).toBe('gallery');
      expect(hostGame.screen).toBe('party');

      const memberRoom = await member.client.waitFor('room:state', (m) => m.room.caseId === 'gallery');
      expect(memberRoom.room.caseId).toBe('gallery');
      const memberGame = (await member.client.waitFor('game:state')).game;
      expect(memberGame.caseId).toBe('gallery');
      expect(memberGame.screen).toBe('party');

      // Clients cannot smuggle themselves into another case through a game action.
      host.client.drain();
      host.client.send({ type: 'game:action', action: { type: 'pickCase', caseId: 'wedding' } });
      const pick = (await host.client.waitFor('game:state')).game;
      expect(pick.caseId).toBe('gallery');
      // ...and can't jump straight into the verdict.
      host.client.send({ type: 'game:action', action: { type: 'goto', screen: 'verdict' } });
      expect((await host.client.waitFor('error')).code).toBe('invalid-action');
    } finally {
      for (const c of opened) c.close();
      await server.close();
    }
  });

  it('sweeps stale rooms and seats after their grace periods', () => {
    const manager = new RoomManager();
    const sent: ServerMessage[] = [];
    const client: Client = {
      send: (msg) => {
        sent.push(msg);
      },
    };
    const created = manager.createRoom(client, PID_A, 'Aarav', WEDDING);
    expect(created.ok).toBe(true);
    if (!created.ok || !created.roomCode) return;
    const code = created.roomCode;
    expect(sent.some((m) => m.type === 'room:state' && m.room.code === code)).toBe(true);

    // Dropped seat can rejoin immediately.
    manager.disconnect(client, PID_A, code);
    expect(manager.stats.rooms).toBe(1);
    expect(manager.rejoin(client, PID_A, code).ok).toBe(true);

    // A room where nobody reconnects is removed after the empty-room grace period.
    manager.disconnect(client, PID_A, code);
    manager.sweep(Date.now() + EMPTY_ROOM_TTL_MS + 1000);
    expect(manager.stats.rooms).toBe(0);

    // In a room with one connected detective, a stale seat is dropped and the host passes over.
    const second: ServerMessage[] = [];
    const client2: Client = {
      send: (msg) => {
        second.push(msg);
      },
    };
    const room2 = manager.createRoom(client, PID_A, 'Aarav', WEDDING);
    if (!room2.ok || !room2.roomCode) throw new Error('room not created');
    expect(manager.joinRoom(client2, PID_B, 'Riya', room2.roomCode).ok).toBe(true);
    manager.disconnect(client, PID_A, room2.roomCode);
    manager.sweep(Date.now() + DISCONNECT_TTL_MS + 1000);
    const latest = [...second].reverse().find((m) => m.type === 'room:state');
    expect(latest?.type === 'room:state' ? latest.room.players.map((p) => p.id) : []).toEqual([PID_B]);
    expect(latest?.type === 'room:state' ? latest.room.hostId : '').toBe(PID_B);
  });
});
