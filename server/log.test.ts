import { describe, expect, it } from 'vitest';
import { createLogger } from './log';

describe('structured logger', () => {
  it('writes one JSON line per log with level, message and fields', () => {
    const lines: string[] = [];
    const logger = createLogger((line) => lines.push(line), { service: 'caseroom' });

    logger.info('server ready', { port: 8080 });
    logger.warn('slow client');
    logger.error('boom', { code: 'E_TEST' });

    expect(lines).toHaveLength(3);
    const parsed = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(parsed[0]).toMatchObject({
      level: 'info',
      message: 'server ready',
      service: 'caseroom',
      port: 8080,
    });
    expect(typeof parsed[0].ts).toBe('string');
    expect(parsed[1]).toMatchObject({ level: 'warn', message: 'slow client', service: 'caseroom' });
    expect(parsed[2]).toMatchObject({ level: 'error', message: 'boom', service: 'caseroom', code: 'E_TEST' });
  });
});
