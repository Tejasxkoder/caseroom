import { createRedisCluster } from './cluster';
import { loadConfig } from './config';
import { log } from './log';
import { startCaseRoomServer } from './server';

const config = loadConfig();
const cluster = config.redisUrl ? createRedisCluster(config.redisUrl) : undefined;
const server = await startCaseRoomServer({
  port: config.port,
  host: config.host,
  allowedOrigins: config.allowedOrigins,
  cluster,
});

const displayHost = config.host === '0.0.0.0' ? 'localhost' : config.host;
log.info('live room server ready', {
  port: server.port,
  host: config.host,
  cluster: cluster ? 'redis' : 'single',
  allowedOrigins: config.allowedOrigins.length > 0 ? config.allowedOrigins : 'any',
  health: `http://localhost:${server.port}/health`,
  websocket: `ws://${displayHost}:${server.port}/ws`,
});

let closing = false;
const shutdown = (signal: NodeJS.Signals) => {
  if (closing) return;
  closing = true;
  log.info('shutting down', { signal });
  // Never hang a deploy on a stuck socket: force exit after five seconds.
  const force = setTimeout(() => process.exit(1), 5000);
  force.unref();
  void server
    .close()
    .then(async () => {
      await cluster?.close();
      clearTimeout(force);
      process.exit(0);
    })
    .catch((err: unknown) => {
      log.error('shutdown failed', { error: err instanceof Error ? err.message : String(err) });
      process.exit(1);
    });
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
