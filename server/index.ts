import { createRedisCluster } from './cluster';
import { loadConfig } from './config';
import { startCaseRoomServer } from './server';

const config = loadConfig();
const cluster = config.redisUrl ? createRedisCluster(config.redisUrl) : undefined;
const server = await startCaseRoomServer({
  port: config.port,
  host: config.host,
  allowedOrigins: config.allowedOrigins,
  cluster,
});

console.log(`[caseroom] live room server ready`);
console.log(`[caseroom] health: http://localhost:${server.port}/health`);
const displayHost = config.host === '0.0.0.0' ? 'localhost' : config.host;
console.log(`[caseroom] websocket: ws://${displayHost}:${server.port}/ws`);
console.log(`[caseroom] room sync: ${cluster ? 'redis' : 'single instance (set REDIS_URL to share rooms)'}`);
if (config.allowedOrigins.length > 0) {
  console.log(`[caseroom] allowed origins: ${config.allowedOrigins.join(', ')}`);
} else {
  console.log(`[caseroom] allowed origins: any (set ALLOWED_ORIGINS to restrict)`);
}

let closing = false;
const shutdown = (signal: NodeJS.Signals) => {
  if (closing) return;
  closing = true;
  console.log(`[caseroom] ${signal} received, closing server`);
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
      console.error('[caseroom] shutdown failed:', err);
      process.exit(1);
    });
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
