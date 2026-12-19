export type LogLevel = 'info' | 'warn' | 'error';

export interface Logger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

export type LogSink = (line: string) => void;

const defaultSink: LogSink = (line) => console.log(line);

/** Minimal structured logger: one JSON object per line, ready for log collectors. */
export function createLogger(sink: LogSink = defaultSink, base: Record<string, unknown> = {}): Logger {
  const write = (level: LogLevel, message: string, fields?: Record<string, unknown>) => {
    sink(JSON.stringify({ ts: new Date().toISOString(), level, message, ...base, ...(fields ?? {}) }));
  };
  return {
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields),
  };
}

export const log = createLogger(undefined, { service: 'caseroom', pid: process.pid });
