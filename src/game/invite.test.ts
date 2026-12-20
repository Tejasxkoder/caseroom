import { describe, expect, it } from 'vitest';
import { inviteCodeFromSearch, inviteLink } from './invite';

describe('room invite links', () => {
  it('reads a valid room code from the query string, case-insensitively', () => {
    expect(inviteCodeFromSearch('?room=KX7Q-2M')).toBe('KX7Q-2M');
    expect(inviteCodeFromSearch('?room=kx7q-2m')).toBe('KX7Q-2M');
    expect(inviteCodeFromSearch('?foo=1&room=ab12-9z&bar=2')).toBe('AB12-9Z');
  });

  it('ignores missing or malformed room codes', () => {
    expect(inviteCodeFromSearch('')).toBeNull();
    expect(inviteCodeFromSearch('?room=')).toBeNull();
    expect(inviteCodeFromSearch('?room=NOPE')).toBeNull();
    expect(inviteCodeFromSearch('?room=KX7Q-2M-EXTRA')).toBeNull();
  });

  it('builds an invite link that round-trips through the parser', () => {
    const link = inviteLink('https://caseroom.example', '/play', 'kx7q-2m');
    expect(link).toBe('https://caseroom.example/play?room=KX7Q-2M');
    expect(inviteCodeFromSearch(new URL(link).search)).toBe('KX7Q-2M');
  });
});
