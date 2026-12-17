import { useEffect, useRef, useState } from 'react';
import type { ClientMessage, RoomView, ServerMessage } from '../../shared/protocol';
import type { Action, GameState } from './engine';

export type LiveStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export interface LiveApi {
  status: LiveStatus;
  /** True while a saved session from this tab is being restored after a reload. */
  restoring: boolean;
  room: RoomView | null;
  youId: string;
  game: GameState | null;
  error: string | null;
  createRoom: (name: string, caseId: string) => void;
  joinRoom: (name: string, code: string) => void;
  leaveRoom: () => void;
  sendAction: (action: Action) => void;
  sendChat: (text: string) => void;
  setCase: (caseId: string) => void;
  start: () => void;
  ready: () => void;
}

const PLAYER_KEY = 'caseroom.playerId';
const SESSION_KEY = 'caseroom.session';

function makePlayerId(): string {
  try {
    const existing = sessionStorage.getItem(PLAYER_KEY);
    if (existing) return existing;
    const id = crypto.randomUUID();
    sessionStorage.setItem(PLAYER_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function readSession(): string | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { code?: unknown };
    return typeof parsed.code === 'string' ? parsed.code : null;
  } catch {
    return null;
  }
}

function writeSession(code: string): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code }));
  } catch {
    /* storage may be blocked — session simply won't survive a reload */
  }
}

function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

function liveUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured) return configured;
  const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${window.location.host}/ws`;
}

/**
 * Live room connection: plain WebSocket to the CaseRoom server.
 * The server owns every player's game state; this hook only sends intents and caches the latest snapshot.
 */
export function useLiveRoom(): LiveApi {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  const [youId, setYouId] = useState<string>(() => makePlayerId());
  const [status, setStatus] = useState<LiveStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<boolean>(() => readSession() != null);

  const playerIdRef = useRef<string>(youId);
  const roomRef = useRef<RoomView | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionRef = useRef<string | null>(readSession());
  const wantRoomRef = useRef<boolean>(!!sessionRef.current);
  const pendingRef = useRef<ClientMessage | null>(null);
  const retryRef = useRef<number | null>(null);
  const retriesRef = useRef(0);
  const errorTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const showError = (message: string) => {
    setError(message);
    if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
    errorTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setError(null);
    }, 5000);
  };

  const clearRoomState = () => {
    roomRef.current = null;
    sessionRef.current = null;
    clearSession();
    setRoom(null);
    setGame(null);
    setStatus('idle');
    setRestoring(false);
  };

  const handleMessage = (msg: ServerMessage) => {
    if (!mountedRef.current) return;

    if (msg.type === 'room:state') {
      if (!wantRoomRef.current) return;
      roomRef.current = msg.room;
      setRoom(msg.room);
      setYouId(msg.youId);
      playerIdRef.current = msg.youId;
      sessionRef.current = msg.room.code;
      writeSession(msg.room.code);
      setStatus('connected');
      setRestoring(false);
      retriesRef.current = 0;
      return;
    }

    if (msg.type === 'game:state') {
      if (!wantRoomRef.current) return;
      setGame(msg.game);
      return;
    }

    if (msg.type === 'error') {
      setRestoring(false);
      showError(msg.message);
      if (msg.code === 'room-not-found' || msg.code === 'not-in-room' || msg.code === 'bad-player') {
        clearRoomState();
      } else if (!roomRef.current) {
        setStatus('idle');
      }
    }
  };

  const ensureSocket = (payload: ClientMessage) => {
    pendingRef.current = payload;
    const existing = wsRef.current;
    if (existing && existing.readyState === WebSocket.OPEN) {
      pendingRef.current = null;
      existing.send(JSON.stringify(payload));
      return;
    }
    if (existing && existing.readyState === WebSocket.CONNECTING) return;

    setStatus(sessionRef.current ? 'reconnecting' : 'connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(liveUrl());
    } catch {
      pendingRef.current = null;
      setStatus('idle');
      showError('Could not open the room connection.');
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      retriesRef.current = 0;
      const msg = pendingRef.current;
      pendingRef.current = null;
      if (msg) ws.send(JSON.stringify(msg));
    };

    ws.onmessage = (ev) => {
      if (wsRef.current !== ws) return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      handleMessage(msg);
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      const neverOpened = pendingRef.current != null;
      pendingRef.current = null;

      if (neverOpened && !roomRef.current) {
        // First create/join/rejoin attempt could not reach the server.
        sessionRef.current = null;
        clearSession();
        setStatus('idle');
        setRestoring(false);
        showError('Room server is offline. Start it with "npm run server" and try again.');
        return;
      }

      if (sessionRef.current && wantRoomRef.current) {
        setStatus('reconnecting');
        scheduleReconnect();
      } else {
        setStatus('idle');
      }
    };

    ws.onerror = () => {
      /* onclose handles the retry/cleanup */
    };
  };

  const scheduleReconnect = () => {
    if (retryRef.current != null) return;
    const code = sessionRef.current;
    if (!code) return;
    if (retriesRef.current >= 8) {
      showError('Lost connection to the room. Rejoin with the room code.');
      clearRoomState();
      return;
    }
    const delay = Math.min(500 * 2 ** retriesRef.current, 4000);
    retriesRef.current += 1;
    retryRef.current = window.setTimeout(() => {
      retryRef.current = null;
      const stillCode = sessionRef.current;
      if (!stillCode || !wantRoomRef.current) return;
      ensureSocket({ type: 'room:rejoin', playerId: playerIdRef.current, code: stillCode });
    }, delay);
  };

  useEffect(() => {
    mountedRef.current = true;
    const saved = sessionRef.current;
    if (saved) {
      wantRoomRef.current = true;
      ensureSocket({ type: 'room:rejoin', playerId: playerIdRef.current, code: saved });
    }
    return () => {
      mountedRef.current = false;
      if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
      if (retryRef.current) window.clearTimeout(retryRef.current);
      const ws = wsRef.current;
      wsRef.current = null;
      pendingRef.current = null;
      if (ws && ws.readyState <= WebSocket.OPEN) ws.close();
      // Keep sessionStorage so a reload can rejoin the same seat.
    };
    // Runs once on mount; all helpers only touch refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetError = () => {
    if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
    errorTimerRef.current = null;
    setError(null);
  };

  const sendNow = (msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  };

  const createRoom = (name: string, caseId: string) => {
    resetError();
    clearRoomState();
    wantRoomRef.current = true;
    retriesRef.current = 0;
    setYouId(playerIdRef.current);
    ensureSocket({ type: 'room:create', playerId: playerIdRef.current, name, caseId });
  };

  const joinRoom = (name: string, code: string) => {
    resetError();
    clearRoomState();
    wantRoomRef.current = true;
    retriesRef.current = 0;
    setYouId(playerIdRef.current);
    ensureSocket({
      type: 'room:join',
      playerId: playerIdRef.current,
      name,
      code: code.trim().toUpperCase(),
    });
  };

  const leaveRoom = () => {
    wantRoomRef.current = false;
    if (retryRef.current) {
      window.clearTimeout(retryRef.current);
      retryRef.current = null;
    }
    retriesRef.current = 0;
    sendNow({ type: 'room:leave' });
    resetError();
    clearRoomState();
  };

  const sendAction = (action: Action) => sendNow({ type: 'game:action', action });
  const sendChat = (text: string) => sendNow({ type: 'chat:send', text });
  const setCase = (caseId: string) => sendNow({ type: 'room:setCase', caseId });
  const start = () => sendNow({ type: 'room:start' });
  const ready = () => sendNow({ type: 'room:ready' });

  return {
    status,
    restoring,
    room,
    youId,
    game,
    error,
    createRoom,
    joinRoom,
    leaveRoom,
    sendAction,
    sendChat,
    setCase,
    start,
    ready,
  };
}
