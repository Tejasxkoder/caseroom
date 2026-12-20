import { ROOM_CODE_PATTERN } from '../../shared/protocol';

/** Room code from a `?room=XXXX-XX` invite link, or null when absent or malformed. */
export function inviteCodeFromSearch(search: string): string | null {
  const raw = new URLSearchParams(search).get('room');
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  return ROOM_CODE_PATTERN.test(code) ? code : null;
}

/** Shareable invite URL for a room, based on the current page location. */
export function inviteLink(origin: string, pathname: string, code: string): string {
  const clean = code.trim().toUpperCase();
  return `${origin}${pathname}?room=${encodeURIComponent(clean)}`;
}
