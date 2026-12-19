import express from 'express';
import { createServer, type Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { ClientMessage } from '../shared/protocol';
import type { RoomCluster } from './cluster';
import { isOriginAllowed } from './config';
import { log } from './log';
import { DEFAULT_RATE_LIMIT, RateLimiter, type RateLimitOptions } from './rateLimit';
import { RoomManager, type Client } from './rooms';

export interface CaseRoomServer {
  port: number;
  manager: RoomManager;
  close(): Promise<void>;
}

export interface StartOptions {
  port?: number;
  host?: string;
  allowedOrigins?: string[];
  /** Optional shared cluster for running several servers behind one room set. */
  cluster?: RoomCluster;
  /** Per-connection message budget; defaults to DEFAULT_RATE_LIMIT. */
  rateLimit?: RateLimitOptions;
}

const HEARTBEAT_MS = 30_000;
const SWEEP_MS = 60_000;

/** Boot the Express health app + plain-WebSocket room gateway on one HTTP server. */
export async function startCaseRoomServer(options: StartOptions = {}): Promise<CaseRoomServer> {
  const port = options.port ?? 8080;
  const host = options.host ?? '0.0.0.0';
  const allowedOrigins = options.allowedOrigins ?? [];
  const manager = new RoomManager(options.cluster);
  await manager.connect();

  const app = express();

  // Let the configured frontend origin(s) call the HTTP endpoints from a browser.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isOriginAllowed(origin, allowedOrigins)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'caseroom-live',
      cluster: manager.clusterKind,
      uptimeSec: Math.round(process.uptime()),
      ...manager.stats,
    });
  });
  app.get('/', (_req, res) => {
    res.type('text/plain').send('CaseRoom live room server. Connect with WebSocket at /ws.');
  });

  const httpServer: Server = createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  // Handle the HTTP upgrade ourselves so the origin allowlist can reject
  // cross-site browsers before a socket is ever created.
  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      pathname = '';
    }
    if (pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (!isOriginAllowed(req.headers.origin, allowedOrigins)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const alive = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (socket: WebSocket) => {
    alive.set(socket, true);
    socket.on('pong', () => alive.set(socket, true));

    let ctx: { code: string; playerId: string } | null = null;
    const client: Client = {
      send(msg) {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
      },
    };
    const limiter = new RateLimiter(options.rateLimit ?? DEFAULT_RATE_LIMIT);

    const notInRoom = () => {
      client.send({ type: 'error', code: 'not-in-room', message: 'Join or create a room first.' });
    };

    const handle = async (raw: string) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        client.send({ type: 'error', code: 'bad-message', message: 'Invalid message.' });
        return;
      }
      if (!parsed || typeof parsed !== 'object' || typeof (parsed as { type?: unknown }).type !== 'string') {
        client.send({ type: 'error', code: 'bad-message', message: 'Invalid message.' });
        return;
      }
      const msg = parsed as ClientMessage;

      switch (msg.type) {
        case 'room:create': {
          if (ctx) {
            manager.leave(client, ctx.playerId, ctx.code);
            ctx = null;
          }
          const res = manager.createRoom(client, msg.playerId, msg.name, msg.caseId);
          if (res.ok && res.roomCode) ctx = { code: res.roomCode, playerId: msg.playerId };
          break;
        }
        case 'room:join': {
          if (ctx) {
            manager.leave(client, ctx.playerId, ctx.code);
            ctx = null;
          }
          await manager.hydrate(msg.code);
          const res = manager.joinRoom(client, msg.playerId, msg.name, msg.code);
          if (res.ok && res.roomCode) ctx = { code: res.roomCode, playerId: msg.playerId };
          break;
        }
        case 'room:rejoin': {
          const wantedCode = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
          const sameSeat = !!ctx && ctx.playerId === msg.playerId && ctx.code === wantedCode;
          if (ctx && !sameSeat) {
            manager.leave(client, ctx.playerId, ctx.code);
            ctx = null;
          }
          await manager.hydrate(msg.code);
          const res = manager.rejoin(client, msg.playerId, msg.code);
          if (res.ok && res.roomCode) ctx = { code: res.roomCode, playerId: msg.playerId };
          break;
        }
        case 'room:leave': {
          if (ctx) {
            manager.leave(client, ctx.playerId, ctx.code);
            ctx = null;
          }
          break;
        }
        case 'room:ready': {
          if (!ctx) return notInRoom();
          manager.ready(client, ctx.playerId, ctx.code);
          break;
        }
        case 'room:setCase': {
          if (!ctx) return notInRoom();
          manager.setCase(client, ctx.playerId, ctx.code, msg.caseId);
          break;
        }
        case 'room:start': {
          if (!ctx) return notInRoom();
          manager.start(client, ctx.playerId, ctx.code);
          break;
        }
        case 'chat:send': {
          if (!ctx) return notInRoom();
          manager.chat(client, ctx.playerId, ctx.code, msg.text);
          break;
        }
        case 'game:action': {
          if (!ctx) return notInRoom();
          manager.gameAction(client, ctx.playerId, ctx.code, msg.action);
          break;
        }
        default: {
          client.send({ type: 'error', code: 'bad-message', message: 'Unknown message type.' });
          break;
        }
      }
    };

    // Process one socket's messages in order — hydration may await the cluster.
    let queue = Promise.resolve();
    socket.on('message', (data) => {
      if (!limiter.take()) {
        client.send({ type: 'error', code: 'rate-limited', message: 'Too many messages — slow down.' });
        return;
      }
      queue = queue
        .then(() => handle(data.toString()))
        .catch((err) =>
          log.error('message handler failed', { error: err instanceof Error ? err.message : String(err) }),
        );
    });

    socket.on('close', () => {
      if (ctx) {
        manager.disconnect(client, ctx.playerId, ctx.code);
        ctx = null;
      }
    });
    socket.on('error', () => {
      /* close event follows */
    });
  });

  // Protocol-level heartbeat: browsers answer ping frames with pong automatically.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.get(ws) === false) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      try {
        ws.ping();
      } catch {
        /* socket already closing */
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  const sweeper = setInterval(() => manager.sweep(), SWEEP_MS);
  sweeper.unref?.();

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => reject(err);
    httpServer.once('error', onError);
    httpServer.listen(port, host, () => {
      httpServer.off('error', onError);
      resolve();
    });
  });

  const address = httpServer.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;

  return {
    port: actualPort,
    manager,
    async close() {
      clearInterval(heartbeat);
      clearInterval(sweeper);
      for (const ws of wss.clients) ws.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      await manager.close();
    },
  };
}
