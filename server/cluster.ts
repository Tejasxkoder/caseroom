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
