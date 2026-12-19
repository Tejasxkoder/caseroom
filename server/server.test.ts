import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ServerMessage } from '../shared/protocol';
import { startCaseRoomServer, type CaseRoomServer } from './server';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function openSocket(port: number, options?: WebSocket.ClientOptions): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, options);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function expectRejected(url: string, options?: WebSocket.ClientOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, options);
    ws.once('open', () => {
      ws.close();
      reject(new Error('expected the socket to be rejected'));
    });
    ws.once('error', () => resolve());
  });
}

describe('live room server origin guard', () => {
  let server: CaseRoomServer | null = null;

  afterEach(async () => {
    await server?.close();
    server = null;
  });

  it('accepts browsers from allowed origins and rejects others', async () => {
    server = await startCaseRoomServer({
      port: 0,
      host: '127.0.0.1',
      allowedOrigins: ['https://caseroom.vercel.app'],
    });
    const ok = await openSocket(server.port, { origin: 'https://caseroom.vercel.app' });
    ok.close();
    await expectRejected(`ws://127.0.0.1:${server.port}/ws`, { origin: 'https://evil.example' });
  });

  it('accepts clients without an Origin header (non-browser probes)', async () => {
    server = await startCaseRoomServer({
      port: 0,
      host: '127.0.0.1',
      allowedOrigins: ['https://caseroom.vercel.app'],
    });
    const probe = await openSocket(server.port);
    probe.close();
  });

  it('allows any origin when the allowlist is empty', async () => {
    server = await startCaseRoomServer({ port: 0, host: '127.0.0.1' });
    const dev = await openSocket(server.port, { origin: 'http://localhost:5173' });
    dev.close();
  });

  it('rejects upgrades on unknown paths', async () => {
    server = await startCaseRoomServer({ port: 0, host: '127.0.0.1' });
    await expectRejected(`ws://127.0.0.1:${server.port}/not-ws`);
  });
});

describe('health endpoint', () => {
  let server: CaseRoomServer | null = null;

  afterEach(async () => {
    await server?.close();
    server = null;
  });

  it('reports uptime and room stats with CORS only for allowed origins', async () => {
    server = await startCaseRoomServer({
      port: 0,
      host: '127.0.0.1',
      allowedOrigins: ['https://caseroom.vercel.app'],
    });

    const res = await fetch(`http://127.0.0.1:${server.port}/health`, {
      headers: { Origin: 'https://caseroom.vercel.app' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://caseroom.vercel.app');
    const body = (await res.json()) as {
      ok: boolean;
      service: string;
      cluster: string;
      uptimeSec: number;
      rooms: number;
      players: number;
    };
    expect(body).toMatchObject({ ok: true, service: 'caseroom-live', cluster: 'single', rooms: 0, players: 0 });
    expect(typeof body.uptimeSec).toBe('number');
    expect(body.uptimeSec).toBeGreaterThanOrEqual(0);

    const blocked = await fetch(`http://127.0.0.1:${server.port}/health`, {
      headers: { Origin: 'https://evil.example' },
    });
    expect(blocked.status).toBe(200);
    expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('message rate limiting', () => {
  let server: CaseRoomServer | null = null;

  afterEach(async () => {
    await server?.close();
    server = null;
  });

  it('throttles chatty sockets with a rate-limited error', async () => {
    server = await startCaseRoomServer({
      port: 0,
      host: '127.0.0.1',
      rateLimit: { capacity: 3, refillPerSec: 0.001 },
    });
    const ws = await openSocket(server.port);
    const messages: ServerMessage[] = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()) as ServerMessage);
    });

    for (let i = 0; i < 6; i++) ws.send(JSON.stringify({ type: 'room:ready' }));
    const deadline = Date.now() + 1000;
    const codes = () =>
      messages
        .filter((m): m is Extract<ServerMessage, { type: 'error' }> => m.type === 'error')
        .map((m) => m.code);
    while (!codes().includes('rate-limited') && Date.now() < deadline) await sleep(10);

    expect(codes().filter((c) => c === 'not-in-room')).toHaveLength(3);
    expect(codes().filter((c) => c === 'rate-limited').length).toBeGreaterThanOrEqual(1);
    ws.close();
  });
});
