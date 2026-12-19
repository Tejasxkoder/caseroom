import { createClient } from 'redis';
import { log } from './log';
import { decodeSnapshot, encodeSnapshot, type RoomSnapshot } from './snapshot';

export type ClusterEventType = 'room:changed' | 'room:deleted';

export interface ClusterEvent {
  /** Manager instance that produced the event; an origin skips its own echo. */
  origin: string;
  type: ClusterEventType;
  code: string;
}

/** Shared room state + change notifications so several servers can host one room. */
export interface RoomCluster {
  readonly kind: 'memory' | 'redis';
  saveRoom(snapshot: RoomSnapshot): Promise<void>;
  loadRoom(code: string): Promise<RoomSnapshot | null>;
  deleteRoom(code: string): Promise<void>;
  publish(event: ClusterEvent): Promise<void>;
  subscribe(handler: (event: ClusterEvent) => void): Promise<void> | void;
  unsubscribe(handler: (event: ClusterEvent) => void): void;
  close(): Promise<void>;
}

/** In-process cluster used by tests to simulate several servers sharing one store. */
export function createMemoryCluster(): RoomCluster {
  const rooms = new Map<string, string>();
  const handlers = new Set<(event: ClusterEvent) => void>();

  return {
    kind: 'memory',
    async saveRoom(snapshot) {
      rooms.set(snapshot.code, encodeSnapshot(snapshot));
    },
    async loadRoom(code) {
      return decodeSnapshot(rooms.get(code) ?? null);
    },
    async deleteRoom(code) {
      rooms.delete(code);
    },
    async publish(event) {
      // Deliver on a microtask so callers never observe synchronous re-entrancy.
      queueMicrotask(() => {
        for (const handler of [...handlers]) handler(event);
      });
    },
    subscribe(handler) {
      handlers.add(handler);
    },
    unsubscribe(handler) {
      handlers.delete(handler);
    },
    async close() {
      handlers.clear();
      rooms.clear();
    },
  };
}

const CHANNEL = 'caseroom:rooms';
const KEY_PREFIX = 'caseroom:room:';

function decodeEvent(raw: string): ClusterEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const event = parsed as Record<string, unknown>;
  if (typeof event.origin !== 'string' || typeof event.code !== 'string') return null;
  if (event.type !== 'room:changed' && event.type !== 'room:deleted') return null;
  return { origin: event.origin, type: event.type, code: event.code };
}

/**
 * Redis-backed cluster: room snapshots live in keys under `caseroom:room:<code>`
 * and change notifications fan out over the `caseroom:rooms` pub/sub channel.
 */
export function createRedisCluster(url: string): RoomCluster {
  const publisher = createClient({ url });
  const subscriber = publisher.duplicate();
  const handlers = new Set<(event: ClusterEvent) => void>();
  let connecting: Promise<void> | null = null;

  const ready = () => {
    if (!connecting) {
      connecting = (async () => {
        publisher.on('error', (err) => log.error('redis publisher error', { error: err.message }));
        subscriber.on('error', (err) => log.error('redis subscriber error', { error: err.message }));
        await Promise.all([publisher.connect(), subscriber.connect()]);
        await subscriber.subscribe(CHANNEL, (raw: string) => {
          const event = decodeEvent(raw);
          if (!event) return;
          for (const handler of [...handlers]) handler(event);
        });
      })().catch((err: unknown) => {
        connecting = null;
        throw err;
      });
    }
    return connecting;
  };

  return {
    kind: 'redis',
    async saveRoom(snapshot) {
      await ready();
      await publisher.set(KEY_PREFIX + snapshot.code, encodeSnapshot(snapshot));
    },
    async loadRoom(code) {
      await ready();
      return decodeSnapshot(await publisher.get(KEY_PREFIX + code));
    },
    async deleteRoom(code) {
      await ready();
      await publisher.del(KEY_PREFIX + code);
    },
    async publish(event) {
      await ready();
      await publisher.publish(CHANNEL, JSON.stringify(event));
    },
    async subscribe(handler) {
      handlers.add(handler);
      await ready();
    },
    unsubscribe(handler) {
      handlers.delete(handler);
    },
    async close() {
      handlers.clear();
      const clients = [publisher, subscriber];
      await Promise.all(
        clients.map(async (client) => {
          if (client.isOpen) await client.quit();
        }),
      );
    },
  };
}
