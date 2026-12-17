import { startCaseRoomServer } from './server';

const port = Number(process.env.PORT ?? 8080);
const server = await startCaseRoomServer({ port });

console.log(`[caseroom] live room server ready`);
console.log(`[caseroom] health: http://localhost:${server.port}/health`);
console.log(`[caseroom] websocket: ws://localhost:${server.port}/ws`);

let closing = false;
const shutdown = () => {
  if (closing) return;
  closing = true;
  void server.close().then(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
