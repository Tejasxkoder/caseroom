import { randomInt, randomUUID } from 'node:crypto';
import { getCase } from '../src/game/cases';
import {
  createGame,
  gameReducer,
  stamp,
  suspectById,
  visibleSuspects,
  type Action,
  type GameState,
  type Screen,
} from '../src/game/engine';
import {
  MAX_CHAT_LENGTH,
  MAX_NAME_LENGTH,
  MAX_ROOM_PLAYERS,
  ROOM_CODE_PATTERN,
  type RoomPhase,
  type RoomView,
  type ServerErrorCode,
  type ServerMessage,
} from '../shared/protocol';
import type { ClusterEvent, RoomCluster } from './cluster';
import { log } from './log';
import type { RoomSnapshot } from './snapshot';

/** Everything a connected transport needs to do: push a JSON message to one client. */
export interface Client {
  send(msg: ServerMessage): void;
}

interface LivePlayer {
  id: string;
  name: string;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  /** Private game state — only ever sent back to this player. */
  game: GameState;
  client: Client | null;
}

interface LiveRoom {
  code: string;
  caseId: string;
  hostId: string;
  phase: RoomPhase;
  createdAt: number;
  log: string[];
  players: Map<string, LivePlayer>;
}

export type OpResult =
  | { ok: true; roomCode?: string }
  | { ok: false; error: ServerErrorCode; message: string };

export const DISCONNECT_TTL_MS = 5 * 60_000;
export const EMPTY_ROOM_TTL_MS = 5 * 60_000;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const SCREENS: Screen[] = ['lobby', 'party', 'brief', 'room', 'board', 'accuse', 'verdict'];

function fail(client: Client, error: ServerErrorCode, message: string): OpResult {
  client.send({ type: 'error', code: error, message });
  return { ok: false, error, message };
}

const OK: OpResult = { ok: true };

function validPlayerId(raw: unknown): raw is string {
  return typeof raw === 'string' && PLAYER_ID_PATTERN.test(raw);
}

function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
  return name.length > 0 ? name : null;
}

function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return ROOM_CODE_PATTERN.test(code) ? code : null;
}

function validCaseId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  return getCase(raw).id === raw ? raw : null;
}

function view(room: LiveRoom): RoomView {
  return {
    code: room.code,
    caseId: room.caseId,
    hostId: room.hostId,
    phase: room.phase,
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      host: p.id === room.hostId,
      ready: p.id === room.hostId ? true : p.ready,
      connected: p.connected,
    })),
    log: room.log.slice(-8),
    createdAt: room.createdAt,
  };
}

function toSnapshot(room: LiveRoom): RoomSnapshot {
  return {
    version: 1,
    code: room.code,
    caseId: room.caseId,
    hostId: room.hostId,
    phase: room.phase,
    createdAt: room.createdAt,
    log: [...room.log],
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      ready: p.ready,
      connected: p.connected,
      disconnectedAt: p.disconnectedAt,
      game: p.game,
    })),
  };
}

/**
 * Server-authoritative rooms. Each player owns an independent GameState;
 * the only things shared inside a room are membership, case choice, phase and squad chat.
 * When a cluster is supplied, room snapshots are also persisted and mirrored across instances.
 */
export class RoomManager {
  private rooms = new Map<string, LiveRoom>();
  private readonly instanceId = randomUUID();
  private writes: Promise<void> = Promise.resolve();

  constructor(private readonly cluster?: RoomCluster) {}

  get clusterKind(): 'memory' | 'redis' | 'single' {
    return this.cluster?.kind ?? 'single';
  }

  /* ------------------------------ cluster sync ------------------------------ */

  private readonly onClusterEvent = (event: ClusterEvent): void => {
    if (event.origin === this.instanceId) return;
    if (event.type === 'room:deleted') {
      this.rooms.delete(event.code);
      return;
    }
    void this.pull(event.code);
  };

  /** Subscribe to room changes from other instances. No-op without a cluster. */
  async connect(): Promise<void> {
    await this.cluster?.subscribe(this.onClusterEvent);
  }

  /** Unsubscribe and flush pending snapshot writes before the server closes. */
  async close(): Promise<void> {
    if (!this.cluster) return;
    this.cluster.unsubscribe(this.onClusterEvent);
    await this.writes;
  }

  /** Load a room created on another instance before joining or rejoining it. */
  async hydrate(codeRaw: unknown): Promise<void> {
    const cluster = this.cluster;
    if (!cluster || typeof codeRaw !== 'string') return;
    const code = normalizeCode(codeRaw);
    if (!code || this.rooms.has(code)) return;
    const snapshot = await cluster.loadRoom(code);
    if (snapshot) this.applySnapshot(snapshot);
  }

  private persist(room: LiveRoom): void {
    const cluster = this.cluster;
    if (!cluster) return;
    const snapshot = toSnapshot(room);
    this.writes = this.writes
      .then(async () => {
        await cluster.saveRoom(snapshot);
        await cluster.publish({ origin: this.instanceId, type: 'room:changed', code: snapshot.code });
      })
      .catch((err: unknown) => {
        log.error('failed to sync room', {
          code: snapshot.code,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }

  private dropRoom(code: string): void {
    this.rooms.delete(code);
    const cluster = this.cluster;
    if (!cluster) return;
    this.writes = this.writes
      .then(async () => {
        await cluster.deleteRoom(code);
        await cluster.publish({ origin: this.instanceId, type: 'room:deleted', code });
      })
      .catch((err: unknown) => {
        log.error('failed to remove room', {
          code,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }

  private async pull(code: string): Promise<void> {
    const cluster = this.cluster;
    if (!cluster) return;
    try {
      const snapshot = await cluster.loadRoom(code);
      if (!snapshot) {
        this.rooms.delete(code);
        return;
      }
      this.applySnapshot(snapshot);
    } catch (err) {
      log.error('failed to load room', {
        code,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private applySnapshot(snapshot: RoomSnapshot): void {
    const existing = this.rooms.get(snapshot.code);
    const previousGames = new Map<string, string>();
    if (existing) {
      for (const player of existing.players.values()) {
        previousGames.set(player.id, JSON.stringify(player.game));
      }
    }

    const room: LiveRoom = {
      code: snapshot.code,
      caseId: snapshot.caseId,
      hostId: snapshot.hostId,
      phase: snapshot.phase,
      createdAt: snapshot.createdAt,
      log: [...snapshot.log],
      players: new Map(),
    };
    for (const saved of snapshot.players) {
      room.players.set(saved.id, {
        id: saved.id,
        name: saved.name,
        ready: saved.ready,
        connected: saved.connected,
        disconnectedAt: saved.disconnectedAt,
        game: saved.game,
        // Socket handles stay local to this instance; only the room data is shared.
        client: existing?.players.get(saved.id)?.client ?? null,
      });
    }
    this.rooms.set(room.code, room);

    for (const player of room.players.values()) {
      if (!player.client) continue;
      this.sendRoom(room, player);
      if (previousGames.get(player.id) !== JSON.stringify(player.game)) {
        this.sendGame(player);
      }
    }
  }

  get stats(): { rooms: number; players: number } {
    let players = 0;
    for (const room of this.rooms.values()) {
      for (const p of room.players.values()) if (p.connected) players += 1;
    }
    return { rooms: this.rooms.size, players };
  }

  /* ------------------------------ helpers ------------------------------ */

  private newCode(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      const part = (n: number) =>
        Array.from({ length: n }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
      const code = `${part(4)}-${part(2)}`;
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Could not allocate a room code');
  }

  private sendRoom(room: LiveRoom, player: LivePlayer): void {
    player.client?.send({ type: 'room:state', room: view(room), youId: player.id });
  }

  private sendGame(player: LivePlayer): void {
    player.client?.send({ type: 'game:state', game: player.game });
  }

  private broadcastRoom(room: LiveRoom): void {
    for (const p of room.players.values()) {
      if (p.connected && p.client) this.sendRoom(room, p);
    }
  }

  private promoteHost(room: LiveRoom): void {
    const next = [...room.players.values()].find((p) => p.connected) ?? room.players.values().next().value;
    if (!next || next.id === room.hostId) return;
    room.hostId = next.id;
    next.ready = true;
    room.log.push(`${next.name} is now host`);
  }

  private locate(
    client: Client,
    playerIdRaw: unknown,
    codeRaw: unknown,
  ): { room: LiveRoom; player: LivePlayer } | null {
    if (!validPlayerId(playerIdRaw)) {
      fail(client, 'bad-player', 'Invalid player session.');
      return null;
    }
    const code = normalizeCode(codeRaw);
    const room = code ? this.rooms.get(code) : undefined;
    if (!room) {
      fail(client, 'not-in-room', 'You are not in a room.');
      return null;
    }
    const player = room.players.get(playerIdRaw);
    if (!player) {
      fail(client, 'not-in-room', 'You are not in this room.');
      return null;
    }
    return { room, player };
  }

  private attach(client: Client, room: LiveRoom, player: LivePlayer): OpResult {
    const wasOffline = !player.connected;
    player.client = client;
    player.connected = true;
    player.disconnectedAt = null;
    if (wasOffline) room.log.push(`${player.name} reconnected`);
    this.broadcastRoom(room);
    this.sendGame(player);
    this.persist(room);
    return { ok: true, roomCode: room.code };
  }

  /* ------------------------------ room lifecycle ------------------------------ */

  createRoom(client: Client, playerIdRaw: unknown, nameRaw: unknown, caseIdRaw: unknown): OpResult {
    if (!validPlayerId(playerIdRaw)) return fail(client, 'bad-player', 'Invalid player session.');
    const name = cleanName(nameRaw);
    if (!name) return fail(client, 'bad-name', 'Enter a detective name first.');
    const caseId = validCaseId(caseIdRaw);
    if (!caseId) return fail(client, 'bad-case', 'Unknown case file.');

    const code = this.newCode();
    const room: LiveRoom = {
      code,
      caseId,
      hostId: playerIdRaw,
      phase: 'waiting',
      createdAt: Date.now(),
      log: [`${name} created the room`],
      players: new Map(),
    };
    const player: LivePlayer = {
      id: playerIdRaw,
      name,
      ready: true,
      connected: true,
      disconnectedAt: null,
      client,
      game: gameReducer(createGame(caseId), { type: 'goto', screen: 'party' }),
    };
    room.players.set(player.id, player);
    this.rooms.set(code, room);
    this.sendRoom(room, player);
    this.sendGame(player);
    this.persist(room);
    return { ok: true, roomCode: code };
  }

  joinRoom(client: Client, playerIdRaw: unknown, nameRaw: unknown, codeRaw: unknown): OpResult {
    if (!validPlayerId(playerIdRaw)) return fail(client, 'bad-player', 'Invalid player session.');
    const code = normalizeCode(codeRaw);
    if (!code) return fail(client, 'bad-code', 'Enter a room code like KX7Q-2M.');
    const room = this.rooms.get(code);
    if (!room) return fail(client, 'room-not-found', 'No room with that code. Check the code or ask for a new one.');

    // Same player session already in this room → treat as a reconnect.
    const existing = room.players.get(playerIdRaw);
    if (existing) return this.attach(client, room, existing);

    if (room.players.size >= MAX_ROOM_PLAYERS) {
      return fail(client, 'room-full', `That room is full (${MAX_ROOM_PLAYERS} detectives max).`);
    }
    const name = cleanName(nameRaw);
    if (!name) return fail(client, 'bad-name', 'Enter a detective name first.');

    const player: LivePlayer = {
      id: playerIdRaw,
      name,
      ready: false,
      connected: true,
      disconnectedAt: null,
      client,
      // Late joiners start fresh: briefing if the case is already running, otherwise the waiting room.
      game: gameReducer(createGame(room.caseId), {
        type: 'goto',
        screen: room.phase === 'started' ? 'brief' : 'party',
      }),
    };
    room.players.set(player.id, player);
    room.log.push(`${name} joined the room`);
    this.broadcastRoom(room);
    this.sendGame(player);
    this.persist(room);
    return { ok: true, roomCode: room.code };
  }

  rejoin(client: Client, playerIdRaw: unknown, codeRaw: unknown): OpResult {
    if (!validPlayerId(playerIdRaw)) return fail(client, 'bad-player', 'Invalid player session.');
    const code = normalizeCode(codeRaw);
    if (!code) return fail(client, 'bad-code', 'Enter a room code like KX7Q-2M.');
    const room = this.rooms.get(code);
    if (!room) return fail(client, 'room-not-found', 'That room has closed.');
    const player = room.players.get(playerIdRaw);
    if (!player) return fail(client, 'not-in-room', 'Your seat is no longer available.');
    return this.attach(client, room, player);
  }

  leave(client: Client, playerId: string, code: string): OpResult {
    void client;
    const room = this.rooms.get(normalizeCode(code) ?? '');
    if (!room) return OK;
    const player = room.players.get(playerId);
    if (!player) return OK;
    player.connected = false;
    player.client = null;
    room.players.delete(playerId);
    room.log.push(`${player.name} left the room`);
    if (room.players.size === 0) {
      this.dropRoom(room.code);
      return OK;
    }
    if (room.hostId === playerId) this.promoteHost(room);
    this.broadcastRoom(room);
    this.persist(room);
    return OK;
  }

  /** Transport dropped: keep the seat for a while so the player can reconnect. */
  disconnect(client: Client, playerId: string, code: string): void {
    const room = this.rooms.get(normalizeCode(code) ?? '');
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player) return;
    // A newer socket may already have re-attached; ignore the stale close.
    if (player.client !== client) return;
    player.client = null;
    player.connected = false;
    player.disconnectedAt = Date.now();
    room.log.push(`${player.name} lost connection`);
    if (room.hostId === player.id) this.promoteHost(room);
    this.broadcastRoom(room);
    this.persist(room);
  }

  ready(client: Client, playerId: unknown, code: unknown): OpResult {
    const found = this.locate(client, playerId, code);
    if (!found) return { ok: false, error: 'not-in-room', message: 'You are not in a room.' };
    const { room, player } = found;
    if (room.phase !== 'waiting') return fail(client, 'already-started', 'The case has already started.');
    if (player.id === room.hostId || player.ready) return OK;
    player.ready = true;
    room.log.push(`${player.name} is ready`);
    this.broadcastRoom(room);
    this.persist(room);
    return OK;
  }

  setCase(client: Client, playerId: unknown, code: unknown, caseIdRaw: unknown): OpResult {
    const found = this.locate(client, playerId, code);
    if (!found) return { ok: false, error: 'not-in-room', message: 'You are not in a room.' };
    const { room, player } = found;
    if (player.id !== room.hostId) return fail(client, 'not-host', 'Only the host can change the case.');
    if (room.phase !== 'waiting') return fail(client, 'already-started', 'The case has already started.');
    const caseId = validCaseId(caseIdRaw);
    if (!caseId) return fail(client, 'bad-case', 'Unknown case file.');
    if (room.caseId === caseId) return OK;

    room.caseId = caseId;
    room.log.push(`${player.name} picked "${getCase(caseId).title}"`);
    for (const p of room.players.values()) {
      const wasParty = p.game.screen === 'party';
      const fresh = createGame(caseId);
      p.game = wasParty ? gameReducer(fresh, { type: 'goto', screen: 'party' }) : fresh;
      if (p.connected) this.sendGame(p);
    }
    this.broadcastRoom(room);
    this.persist(room);
    return OK;
  }

  start(client: Client, playerId: unknown, code: unknown): OpResult {
    const found = this.locate(client, playerId, code);
    if (!found) return { ok: false, error: 'not-in-room', message: 'You are not in a room.' };
    const { room, player } = found;
    if (player.id !== room.hostId) return fail(client, 'not-host', 'Only the host can start the case.');
    if (room.phase !== 'waiting') return fail(client, 'already-started', 'The case has already started.');

    room.phase = 'started';
    room.log.push(`${player.name} started "${getCase(room.caseId).title}"`);
    for (const p of room.players.values()) {
      p.game = gameReducer(createGame(room.caseId), { type: 'goto', screen: 'brief' });
      if (p.connected) this.sendGame(p);
    }
    this.broadcastRoom(room);
    this.persist(room);
    return OK;
  }

  /* ------------------------------ shared chat ------------------------------ */

  chat(client: Client, playerId: unknown, code: unknown, rawText: unknown): OpResult {
    const found = this.locate(client, playerId, code);
    if (!found) return { ok: false, error: 'not-in-room', message: 'You are not in a room.' };
    const { room, player } = found;
    if (room.phase !== 'started') return fail(client, 'not-started', 'The case has not started yet.');

    const text = typeof rawText === 'string' ? rawText.replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT_LENGTH) : '';
    if (!text) return OK;

    const time = stamp();
    for (const p of room.players.values()) {
      p.game = gameReducer(p.game, {
        type: 'addNote',
        note: { who: player.name, text, time, mine: p.id === player.id },
      });
      if (p.connected) this.sendGame(p);
    }
    this.persist(room);
    return OK;
  }

  /* ------------------------------ private game ------------------------------ */

  gameAction(client: Client, playerId: unknown, code: unknown, rawAction: unknown): OpResult {
    const found = this.locate(client, playerId, code);
    if (!found) return { ok: false, error: 'not-in-room', message: 'You are not in a room.' };
    const { room, player } = found;

    const action = sanitizeAction(player.game, rawAction, room);
    if (!action) return fail(client, 'invalid-action', 'That move is not allowed right now.');

    const prev = player.game;
    const next = gameReducer(prev, action);
    if (next !== prev) {
      player.game = next;
      if (next.screen === 'verdict' && prev.screen !== 'verdict') {
        room.log.push(`${player.name} finished the case`);
        this.broadcastRoom(room);
      }
      this.persist(room);
    }
    // Only this player gets their own state — teammates never see it.
    if (player.connected) this.sendGame(player);
    return OK;
  }

  /* ------------------------------ housekeeping ------------------------------ */

  sweep(now = Date.now()): void {
    for (const [code, room] of this.rooms) {
      const values = [...room.players.values()];
      const anyConnected = values.some((p) => p.connected);
      if (!anyConnected) {
        const lastGone = Math.max(...values.map((p) => p.disconnectedAt ?? now));
        if (values.length === 0 || now - lastGone > EMPTY_ROOM_TTL_MS) this.dropRoom(code);
        continue;
      }

      let removedHost = false;
      let changed = false;
      for (const [id, p] of room.players) {
        if (!p.connected && p.disconnectedAt != null && now - p.disconnectedAt > DISCONNECT_TTL_MS) {
          room.players.delete(id);
          changed = true;
          if (id === room.hostId) removedHost = true;
        }
      }
      if (room.players.size === 0) {
        this.dropRoom(code);
        continue;
      }
      if (removedHost) this.promoteHost(room);
      if (changed) {
        this.broadcastRoom(room);
        this.persist(room);
      }
    }
  }
}

/**
 * Turn untrusted wire input into a safe Action, or null to reject it.
 * Room-level facts (case id, host controls, shared chat) can never be changed through game actions.
 */
export function sanitizeAction(
  game: GameState,
  raw: unknown,
  room: { caseId: string; phase: RoomPhase },
): Action | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const type = a.type;
  if (typeof type !== 'string') return null;

  const c = getCase(room.caseId);
  const playing = game.started && (game.screen === 'room' || game.screen === 'board' || game.screen === 'accuse');
  const inRoomScreen = game.started && game.screen === 'room';
  const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

  switch (type) {
    case 'goto': {
      const target = a.screen;
      if (typeof target !== 'string' || !SCREENS.includes(target as Screen)) return null;
      if (target === 'verdict') return null; // only lockAccusation opens the verdict
      if ((target === 'room' || target === 'board' || target === 'accuse') && !game.started) return null;
      if (target === 'brief' && room.phase !== 'started') return null;
      return { type: 'goto', screen: target as Screen };
    }

    case 'pickCase':
      // The host chooses the case for the whole room; a client can only reset to the current one.
      return { type: 'pickCase', caseId: room.caseId };

    case 'startCase':
      if (room.phase !== 'started' || game.screen !== 'brief') return null;
      return { type: 'startCase' };

    case 'selectSuspect': {
      if (!inRoomScreen || !str(a.id, 40)) return null;
      if (!visibleSuspects(game, c).some((s) => s.id === a.id)) return null;
      return { type: 'selectSuspect', id: a.id };
    }

    case 'ask': {
      if (!inRoomScreen) return null;
      const qRaw = a.q;
      if (!qRaw || typeof qRaw !== 'object') return null;
      const id = (qRaw as Record<string, unknown>).id;
      if (typeof id !== 'string') return null;
      // Never trust the question sent by the client — look up the real one.
      const active = suspectById(c, game.active);
      const q = active?.qs.find((x) => x.id === id);
      return q ? { type: 'ask', q } : null;
    }

    case 'setDraft':
      return str(a.text, 240) || a.text === '' ? { type: 'setDraft', text: String(a.text) } : null;

    case 'sendDraft':
      return inRoomScreen ? { type: 'sendDraft' } : null;

    case 'setSearch':
      return typeof a.text === 'string' && a.text.length <= 80 ? { type: 'setSearch', text: a.text } : null;

    case 'setTab':
      return a.tab === 'goals' || a.tab === 'evidence' || a.tab === 'notes' ? { type: 'setTab', tab: a.tab } : null;

    case 'toggleHelp':
      return inRoomScreen ? { type: 'toggleHelp' } : null;

    case 'openPicker':
      return inRoomScreen ? { type: 'openPicker' } : null;

    case 'closePicker':
      return { type: 'closePicker' };

    case 'present':
      if (!inRoomScreen || !str(a.evidenceId, 60)) return null;
      return { type: 'present', evidenceId: a.evidenceId };

    case 'setFocus':
      return str(a.id, 60) ? { type: 'setFocus', id: a.id } : null;

    case 'chooseAccused':
      if (!playing || !str(a.id, 40)) return null;
      if (!visibleSuspects(game, c).some((s) => s.id === a.id)) return null;
      return { type: 'chooseAccused', id: a.id };

    case 'chooseProof':
      if (!playing || !str(a.id, 60)) return null;
      if (!game.found.includes(a.id)) return null;
      return { type: 'chooseProof', id: a.id };

    case 'lockAccusation':
      return playing ? { type: 'lockAccusation' } : null;

    case 'closePopup':
      return { type: 'closePopup' };

    case 'dismissCoach':
      return { type: 'dismissCoach' };

    case 'restart':
      return { type: 'restart' };

    case 'addNote':
    case 'setUnread':
      // Notes are added by the server (loot/lies/twists or squad chat), never by a client.
      return null;

    default:
      return null;
  }
}
