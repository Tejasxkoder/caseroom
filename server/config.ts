/** Environment-driven server configuration. Every value is optional with a safe default. */

export interface ServerConfig {
  port: number;
  host: string;
  /** Browser origins allowed to open a WebSocket. Empty = allow any origin (local dev). */
  allowedOrigins: string[];
  /** Optional Redis URL enabling shared rooms across instances. Null = single instance. */
  redisUrl: string | null;
}

const DEFAULT_PORT = 8080;
const DEFAULT_HOST = '0.0.0.0';

export function parsePort(raw: string | undefined, fallback = DEFAULT_PORT): number {
  if (raw == null || raw.trim() === '') return fallback;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) return fallback;
  return port;
}

export function parseOrigins(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function parseRedisUrl(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  return /^rediss?:\/\//i.test(value) ? value : null;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  return {
    port: parsePort(env.PORT),
    host: env.HOST?.trim() || DEFAULT_HOST,
    allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS),
    redisUrl: parseRedisUrl(env.REDIS_URL),
  };
}

/**
 * Origin allowlist check. Requests without an Origin header (non-browser clients,
 * health probes) are allowed; browsers must match one of the configured origins.
 */
export function isOriginAllowed(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return true;
  if (allowedOrigins.length === 0) return true;
  return allowedOrigins.includes(origin);
}
