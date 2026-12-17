import { describe, expect, it } from 'vitest';
import { isOriginAllowed, loadConfig, parseOrigins, parsePort } from './config';

describe('server config', () => {
  it('falls back to safe defaults when env is empty', () => {
    expect(loadConfig({})).toEqual({ port: 8080, host: '0.0.0.0', allowedOrigins: [] });
  });

  it('reads PORT, HOST and ALLOWED_ORIGINS from the environment', () => {
    const cfg = loadConfig({
      PORT: '9000',
      HOST: '127.0.0.1',
      ALLOWED_ORIGINS: 'https://caseroom.vercel.app, http://localhost:5173',
    });
    expect(cfg).toEqual({
      port: 9000,
      host: '127.0.0.1',
      allowedOrigins: ['https://caseroom.vercel.app', 'http://localhost:5173'],
    });
  });

  it('ignores invalid ports and blank origin entries', () => {
    expect(parsePort('abc')).toBe(8080);
    expect(parsePort('70000')).toBe(8080);
    expect(parsePort('-1')).toBe(8080);
    expect(parsePort('0')).toBe(0);
    expect(parseOrigins(' , ,')).toEqual([]);
    expect(parseOrigins(undefined)).toEqual([]);
  });

  it('allows every origin when no allowlist is configured', () => {
    expect(isOriginAllowed('https://anything.example', [])).toBe(true);
    expect(isOriginAllowed(undefined, ['https://caseroom.example'])).toBe(true);
  });

  it('blocks origins outside the allowlist', () => {
    const allowed = ['https://caseroom.vercel.app'];
    expect(isOriginAllowed('https://caseroom.vercel.app', allowed)).toBe(true);
    expect(isOriginAllowed('http://localhost:5173', allowed)).toBe(false);
  });
});
