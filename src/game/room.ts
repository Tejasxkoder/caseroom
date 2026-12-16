/** Practice rooms — codes and seats. Online rooms come with the live server phase. */

export interface Seat {
  name: string;
  you?: boolean;
  host?: boolean;
  ready: boolean;
  bot?: boolean;
}

export interface Room {
  code: string;
  isHost: boolean;
  members: Seat[];
  log: string[];
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomPart(n: number): string {
  return Array.from({ length: n }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
}

export function newRoomCode(): string {
  return `${randomPart(4)}-${randomPart(2)}`;
}

export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4}-[A-Z0-9]{2}$/;

export const SEAT_COLORS = ['#8E2F3C', '#2F5D55', '#35557A', '#6B4E8A'];
export const BOT_NAMES = ['Riya', 'Aman', 'Neha', 'Dev'];
export const MAX_PLAYERS = 4;

export function createRoom(me: string, host: boolean, code = newRoomCode()): Room {
  return {
    code,
    isHost: host,
    members: [{ name: me, you: true, host, ready: host }],
    log: host ? [`${me} created the room`] : [`${me} joined the room`],
  };
}

export function joinRoom(me: string, code: string): Room {
  const host = me.toLowerCase() === 'riya' ? 'Aman' : 'Riya';
  return {
    code,
    isHost: false,
    members: [
      { name: host, host: true, ready: true },
      { name: me, you: true, ready: false },
    ],
    log: [`${host} created the room`, `${me} joined the room`],
  };
}

export function addBot(room: Room): Room {
  if (room.members.length >= MAX_PLAYERS) return room;
  const taken = room.members.map((m) => m.name.toLowerCase());
  const name = BOT_NAMES.find((n) => !taken.includes(n.toLowerCase()));
  if (!name) return room;
  return {
    ...room,
    members: [...room.members, { name, ready: true, bot: true }],
    log: [...room.log, `${name} (practice bot) joined`],
  };
}

export function markMeReady(room: Room): Room {
  return {
    ...room,
    members: room.members.map((m) => (m.you ? { ...m, ready: true } : m)),
    log: [...room.log, `${room.members.find((m) => m.you)?.name ?? 'You'} is ready`],
  };
}
