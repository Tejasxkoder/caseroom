import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryCluster } from './cluster';
import { startCaseRoomServer, type CaseRoomServer } from './server';

const execFileAsync = promisify(execFile);

describe('deploy smoke script', () => {
  let server: CaseRoomServer | null = null;

  afterEach(async () => {
    await server?.close();
    server = null;
  });

  it('passes against a healthy local server', async () => {
    const running = await startCaseRoomServer({ port: 0, host: '127.0.0.1' });
    server = running;
    const { stdout } = await execFileAsync(
      process.execPath,
      ['scripts/smoke.mjs', `http://127.0.0.1:${running.port}`],
      { cwd: process.cwd(), timeout: 15000 },
    );
    expect(stdout).toContain('Smoke OK');
    expect(stdout).toContain('single cluster');
  }, 20000);

  it('reports cluster mode when the server uses a shared cluster', async () => {
    const cluster = createMemoryCluster();
    const running = await startCaseRoomServer({ port: 0, host: '127.0.0.1', cluster });
    server = running;
    try {
      const { stdout } = await execFileAsync(
        process.execPath,
        ['scripts/smoke.mjs', `http://127.0.0.1:${running.port}`],
        { cwd: process.cwd(), timeout: 15000 },
      );
      expect(stdout).toContain('Smoke OK');
      expect(stdout).toContain('memory cluster');
    } finally {
      await running.close();
      server = null;
      await cluster.close();
    }
  }, 20000);
});
