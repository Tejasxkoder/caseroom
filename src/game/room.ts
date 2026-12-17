/** UI-side room types and seat colours. Live room state comes from the server. */
import { MAX_ROOM_PLAYERS } from '../../shared/protocol';

export interface Seat {
  name: string;
  you?: boolean;
  host?: boolean;
  ready: boolean;
  connected?: boolean;
}

export interface Room {
  code: string;
  isHost: boolean;
  members: Seat[];
  log: string[];
}

export const SEAT_COLORS = ['#8E2F3C', '#2F5D55', '#35557A', '#6B4E8A'];
export const MAX_PLAYERS = MAX_ROOM_PLAYERS;
