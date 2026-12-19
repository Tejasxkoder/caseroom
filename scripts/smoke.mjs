#!/usr/bin/env node
/**
 * Post-deploy smoke check.
 * Usage: node scripts/smoke.mjs <server-base-url>   (or set SMOKE_URL)
 * Verifies GET /health and a throwaway room round-trip over WebSocket.
 */

const rawBase = (process.argv[2] ?? process.env.SMOKE_URL ?? '').trim();
if (!rawBase) {
  console.error('Usage: node scripts/smoke.mjs <server-base-url> (or set SMOKE_URL)');
  process.exit(2);
}

const baseUrl = rawBase.replace(/\/+$/, '');
const TIMEOUT_MS = 8000;

async function checkHealth() {
  const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`GET /health returned HTTP ${res.status}`);
  const body = await res.json();
  if (!body || body.ok !== true) throw new Error(`health payload is not ok: ${JSON.stringify(body)}`);
  return body;
}

function websocketUrl(base) {
  const url = new URL(base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws';
  url.search = '';
  return url.toString();
}

function openSocket(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`WebSocket connect timed out after ${TIMEOUT_MS}ms`));
    }, TIMEOUT_MS);
    ws.addEventListener(
      'open',
      () => {
        clearTimeout(timer);
        resolve(ws);
      },
      { once: true },
    );
    ws.addEventListener(
      'error',
      () => {
        clearTimeout(timer);
        reject(new Error(`WebSocket connection to ${url} failed`));
      },
      { once: true },
    );
  });
}

function waitForMessage(ws, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for ${type}`));
    }, TIMEOUT_MS);
    const onMessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (msg?.type !== type) return;
      cleanup();
      resolve(msg);
    };
    const onError = () => {
      cleanup();
      reject(new Error(`WebSocket error while waiting for ${type}`));
    };
    const onClose = () => {
      cleanup();
      reject(new Error(`WebSocket closed while waiting for ${type}`));
    };
    const cleanup = () => {
      clearTimeout(timer);
      ws.removeEventListener('message', onMessage);
      ws.removeEventListener('error', onError);
      ws.removeEventListener('close', onClose);
    };
    ws.addEventListener('message', onMessage);
    ws.addEventListener('error', onError);
    ws.addEventListener('close', onClose);
  });
}

async function checkRoomRoundTrip() {
  const ws = await openSocket(websocketUrl(baseUrl));
  try {
    const roomWait = waitForMessage(ws, 'room:state');
    const gameWait = waitForMessage(ws, 'game:state');
    ws.send(
      JSON.stringify({
        type: 'room:create',
        playerId: `smoke-${crypto.randomUUID()}`,
        name: 'Smoke',
        caseId: 'wedding',
      }),
    );
    const [roomMsg, gameMsg] = await Promise.all([roomWait, gameWait]);
    if (!roomMsg.room?.code || roomMsg.room.players?.length !== 1) {
      throw new Error('unexpected room:state payload');
    }
    if (gameMsg.game?.screen !== 'party' || gameMsg.game?.caseId !== 'wedding') {
      throw new Error('unexpected game:state payload');
    }
    ws.send(JSON.stringify({ type: 'room:leave' }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { code: roomMsg.room.code, phase: roomMsg.room.phase };
  } finally {
    ws.close();
  }
}

try {
  const health = await checkHealth();
  const room = await checkRoomRoundTrip();
  console.log(
    `Smoke OK: ${health.service} (${health.cluster} cluster) — room ${room.code} created (phase=${room.phase})`,
  );
  process.exit(0);
} catch (err) {
  console.error(`Smoke check failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
