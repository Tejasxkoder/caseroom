import { afterEach, describe, it } from 'vitest';
import WebSocket from 'ws';
import { startCaseRoomServer, type CaseRoomServer } from './server';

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
