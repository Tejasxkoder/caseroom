import type { Action, GameState } from '../src/game/engine';

/** Wire protocol between the browser client and the CaseRoom live room server. */

export const MAX_ROOM_PLAYERS = 4;
export const MAX_NAME_LENGTH = 14;
export const MAX_CHAT_LENGTH = 200;
export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4}-[A-Z0-9]{2}$/;

export type RoomPhase = 'waiting' | 'started';

/** Public view of a player inside a room — safe to show to every member. */
export interface RoomPlayerView {
  id: string;
  name: string;
  host: boolean;
  ready: boolean;
  connected: boolean;
}

/** Public room snapshot. Never contains anyone's private game state. */
export interface RoomView {
  code: string;
  caseId: string;
  hostId: string;
  phase: RoomPhase;
  players: RoomPlayerView[];
  log: string[];
  createdAt: number;
}

export type ClientMessage =
  | { type: 'room:create'; playerId: string; name: string; caseId: string }
  | { type: 'room:join'; playerId: string; name: string; code: string }
  | { type: 'room:rejoin'; playerId: string; code: string }
  | { type: 'room:ready' }
  | { type: 'room:setCase'; caseId: string }
  | { type: 'room:start' }
  | { type: 'room:leave' }
  | { type: 'chat:send'; text: string }
  | { type: 'game:action'; action: Action };

export type ServerErrorCode =
  | 'bad-message'
  | 'bad-player'
  | 'bad-name'
  | 'bad-code'
  | 'bad-case'
  | 'room-not-found'
  | 'room-full'
  | 'not-in-room'
  | 'not-host'
  | 'already-started'
  | 'not-started'
  | 'invalid-action'
  | 'rate-limited';

export type ServerMessage =
  | { type: 'room:state'; room: RoomView; youId: string }
  | { type: 'game:state'; game: GameState }
  | { type: 'error'; code: ServerErrorCode; message: string };
