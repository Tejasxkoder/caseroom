import { useEffect, useReducer, useRef, useState } from 'react';
import { ROOM_CODE_PATTERN } from '../shared/protocol';
import { playSound, stopSound, type SoundName } from './game/audio';
import { DEFAULT_CASE_ID, getCase } from './game/cases';
import {
  createGame,
  evaluateVerdict,
  formatClock,
  gameReducer,
  liveScore,
  stamp,
  stageOf,
  suspectById,
  timeLeftSeconds,
  type Action,
  type Screen,
} from './game/engine';
import { useLiveRoom } from './game/live';
import { inviteCodeFromSearch } from './game/invite';
import type { Room } from './game/room';
import {
  loadName,
  loadProgress,
  loadSound,
  loadTheme,
  saveName,
  saveProgress,
  saveSound,
  saveTheme,
  type Progress,
} from './game/storage';
import type { Question } from './game/types';
import { Accuse } from './screens/Accuse';
import { Board } from './screens/Board';
import { Briefing } from './screens/Briefing';
import { Interrogation } from './screens/Interrogation';
import { Lobby } from './screens/Lobby';
import { Party } from './screens/Party';
import { Verdict } from './screens/Verdict';
import { Header } from './ui/Header';
import { TwistModal } from './ui/TwistModal';

type Theme = 'light' | 'dark';

function initialTheme(): Theme {
  const saved = loadTheme();
  if (saved) return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const [localGame, localDispatch] = useReducer(gameReducer, undefined, () => createGame(DEFAULT_CASE_ID));
  const live = useLiveRoom();
  const liveRoom = live.room;

  // In a live room the server owns the player's private game state; solo play stays local.
  const game = liveRoom && live.game ? live.game : localGame;
  const c = getCase(liveRoom ? liveRoom.caseId : game.caseId);

  const room: Room | null = liveRoom
    ? {
        code: liveRoom.code,
        isHost: liveRoom.hostId === live.youId,
        members: liveRoom.players.map((p) => ({
          name: p.name,
          you: p.id === live.youId,
          host: p.id === liveRoom.hostId,
          ready: p.ready,
          connected: p.connected,
        })),
        log: liveRoom.log,
      }
    : null;

  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [soundOn, setSoundOn] = useState<boolean>(() => loadSound());
  const [inviteCode] = useState<string | null>(() => inviteCodeFromSearch(window.location.search));
  const [name, setName] = useState<string>(() => loadName());
  const [progress, setProgress] = useState<Progress>(() => loadProgress());
  const [now, setNow] = useState(() => Date.now());

  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
  }, [theme]);

  // Case clock tick — runs only while a case is open.
  useEffect(() => {
    if (game.startedAt == null) return;
    if (game.screen !== 'room' && game.screen !== 'board' && game.screen !== 'accuse') return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [game.screen, game.startedAt]);

  // Save the best result the moment the verdict screen opens.
  useEffect(() => {
    if (game.screen !== 'verdict') return;
    const v = evaluateVerdict(game, getCase(game.caseId));
    if (!v) return;
    setProgress((prev) => {
      const old = prev[game.caseId];
      if (old && old.xp >= v.totalXp && old.stars >= v.stars) return prev;
      const next = {
        ...prev,
        [game.caseId]: { stars: Math.max(old?.stars ?? 0, v.stars), xp: Math.max(old?.xp ?? 0, v.totalXp) },
      };
      saveProgress(next);
      return next;
    });
    // Only when the verdict screen is entered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.screen]);

  const cue = (cueName: SoundName) => playSound(cueName, soundRef.current);
  const me = name.trim() || 'You';
  const score = liveScore(game, c);
  const clock = formatClock(timeLeftSeconds(game, now));
  const verdict = game.screen === 'verdict' ? evaluateVerdict(game, c) : null;

  const pageTitle = (() => {
    switch (game.screen) {
      case 'lobby':
        return 'CaseRoom — co-op detective game';
      case 'party':
        return `Waiting room${liveRoom ? ` ${liveRoom.code}` : ''} — CaseRoom`;
      case 'brief':
        return `Briefing: ${c.title} — CaseRoom`;
      case 'room':
        return `${c.title} — CaseRoom`;
      case 'board':
        return `Evidence board: ${c.title} — CaseRoom`;
      case 'accuse':
        return `Accusation: ${c.title} — CaseRoom`;
      case 'verdict':
        return `${verdict?.title ?? 'Verdict'} — ${c.title} — CaseRoom`;
    }
  })();

  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  /** Screens dispatch here: live rooms forward moves to the server, solo runs the reducer locally. */
  const dispatch = (action: Action) => {
    if (liveRoom) {
      live.sendAction(action);
    } else {
      localDispatch(action);
    }
  };

  /* ------------------------------ actions ------------------------------ */

  const backToFreshLobby = () => {
    if (liveRoom) live.leaveRoom();
    localDispatch({ type: 'pickCase', caseId: game.caseId });
  };

  const goLobby = () => {
    backToFreshLobby();
  };

  const pickCase = (id: string) => {
    if (liveRoom) {
      // Only the host can change the case, and only before the room starts.
      if (liveRoom.phase === 'waiting' && liveRoom.hostId === live.youId) live.setCase(id);
      return;
    }
    localDispatch({ type: 'pickCase', caseId: id });
  };

  const clearInviteUrl = () => {
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  };

  const playSolo = () => {
    if (liveRoom) live.leaveRoom();
    clearInviteUrl();
    localDispatch({ type: 'pickCase', caseId: game.caseId });
    localDispatch({ type: 'goto', screen: 'brief' });
    cue('open');
  };

  const onCreateRoom = () => {
    clearInviteUrl();
    live.createRoom(me, game.caseId);
  };

  const onJoinRoom = (code: string): string | null => {
    const clean = code.trim().toUpperCase();
    if (!ROOM_CODE_PATTERN.test(clean)) return 'Enter a room code like KX7Q-2M.';
    clearInviteUrl();
    live.joinRoom(me, clean);
    return null;
  };

  const onOpenParty = () => dispatch({ type: 'goto', screen: 'party' });

  const onName = (v: string) => {
    setName(v);
    saveName(v);
  };

  const onToggleSound = () => {
    if (soundOn) {
      stopSound();
      setSoundOn(false);
      saveSound(false);
    } else {
      setSoundOn(true);
      saveSound(true);
      playSound('message', true);
    }
  };

  const onStartCase = () => {
    cue('open');
    dispatch({ type: 'startCase' });
  };

  const onAsk = (q: Question) => dispatch({ type: 'ask', q });

  const onPresent = (evidenceId: string) => {
    const s = suspectById(c, game.active);
    if (s) {
      const lie = s.lies[stageOf(game, s)];
      const crack = !!lie && lie.breaks === evidenceId;
      cue(crack ? 'right' : 'wrong');
    }
    dispatch({ type: 'present', evidenceId });
  };

  const onSquadMessage = (text: string) => {
    const trimmed = text.trim().slice(0, 200);
    if (!trimmed) return;
    if (liveRoom) {
      live.sendChat(trimmed);
    } else {
      // Solo notes stay local to this device.
      localDispatch({ type: 'addNote', note: { who: me, text: trimmed, time: stamp(), mine: true } });
    }
  };

  const onSelect = (suspectId: string) => dispatch({ type: 'selectSuspect', id: suspectId });

  const onLockAccusation = () => {
    if (!game.accused || !game.proof) {
      dispatch({ type: 'lockAccusation' });
      return;
    }
    const correct = game.accused === c.culprit && game.proof === c.key;
    cue(correct ? 'victory' : 'wrong');
    dispatch({ type: 'lockAccusation' });
  };

  const onLeaveRoom = () => {
    backToFreshLobby();
  };

  const onAnother = () => goLobby();

  const onReplay = () => {
    cue('open');
    if (liveRoom) {
      live.sendAction({ type: 'pickCase', caseId: c.id });
      live.sendAction({ type: 'goto', screen: 'brief' });
    } else {
      localDispatch({ type: 'pickCase', caseId: game.caseId });
      localDispatch({ type: 'goto', screen: 'brief' });
    }
  };

  /* ------------------------------ render ------------------------------ */

  if (!live.game && (live.restoring || live.room)) {
    const rejoining = live.restoring || live.status === 'reconnecting';
    return (
      <div className="app">
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <main id="main" tabIndex={-1} className="page-center">
          <div className="panel party-panel pop" role="status">
            <p className="eyebrow">LIVE ROOM</p>
            <h1 className="display page-title">{rejoining ? 'Rejoining your room…' : 'Opening your room…'}</h1>
            <p className="muted">Restoring your private case file.</p>
          </div>
        </main>
      </div>
    );
  }

  const inGameShell = game.screen === 'room' || game.screen === 'board' || game.screen === 'accuse';

  const announcement =
    game.screen === 'lobby'
      ? `Lobby. Selected case: ${c.title}.`
      : game.screen === 'party'
        ? `Waiting room for ${c.title}.`
        : game.screen === 'brief'
          ? `Briefing: ${c.title}.`
          : game.screen === 'room'
            ? `Interrogation: ${c.title}.`
            : game.screen === 'board'
              ? `Evidence board: ${c.title}.`
              : game.screen === 'accuse'
                ? `Final accusation: ${c.title}.`
                : `Verdict: ${verdict?.title ?? ''}.`;

  const screenForHeader: Screen = game.screen;
  const squad = {
    label: room ? `Room ${room.code}` : 'Solo game',
    members: room ? room.members.map((m) => m.name) : [me],
    inRoom: !!room,
  };
  const canPickCase = !liveRoom || (liveRoom.phase === 'waiting' && liveRoom.hostId === live.youId);

  return (
    <div className={`app ${inGameShell ? 'app-game' : ''}`}>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
      <Header
        screen={screenForHeader}
        caseTitle={c.title}
        caseFile={c.file}
        rank={score.rank}
        xp={score.xp}
        xpPct={score.xpPct}
        left={game.left}
        clock={clock}
        theme={theme}
        soundOn={soundOn}
        onBack={goLobby}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleSound={onToggleSound}
      />

      {live.error && (
        <div className="live-banner" role="alert">
          {live.error}
        </div>
      )}
      {!live.error && live.status === 'reconnecting' && (
        <div className="live-banner" role="status">
          Reconnecting to your room…
        </div>
      )}

      {game.screen === 'lobby' && (
        <Lobby
          game={game}
          progress={progress}
          name={name}
          room={room}
          inviteCode={inviteCode}
          canPickCase={canPickCase}
          onName={onName}
          onPickCase={pickCase}
          onPlaySolo={playSolo}
          onCreateRoom={onCreateRoom}
          onOpenParty={onOpenParty}
          onJoinRoom={onJoinRoom}
        />
      )}

      {game.screen === 'party' && room && liveRoom && (
        <Party
          room={room}
          caseTitle={c.title}
          caseHook={c.hook}
          roomStarted={liveRoom.phase === 'started'}
          myCaseStarted={game.started}
          onReady={() => live.ready()}
          onHostStart={() => {
            cue('open');
            live.start();
          }}
          onBackToCase={() => dispatch({ type: 'goto', screen: 'room' })}
          onOpenBriefing={() => dispatch({ type: 'goto', screen: 'brief' })}
          onLeave={onLeaveRoom}
          onChangeCase={() => dispatch({ type: 'goto', screen: 'lobby' })}
        />
      )}

      {game.screen === 'brief' && (
        <Briefing
          c={c}
          onStart={onStartCase}
          onBack={() => dispatch({ type: 'pickCase', caseId: game.caseId })}
        />
      )}

      {game.screen === 'room' && (
        <Interrogation
          game={game}
          c={c}
          squad={squad}
          dispatch={dispatch}
          onPresent={onPresent}
          onAsk={onAsk}
          onSelect={onSelect}
          onSquadMessage={onSquadMessage}
        />
      )}

      {game.screen === 'board' && <Board game={game} c={c} dispatch={dispatch} />}

      {game.screen === 'accuse' && <Accuse game={game} c={c} dispatch={dispatch} onLock={onLockAccusation} />}

      {game.screen === 'verdict' && verdict && (
        <Verdict game={game} c={c} verdict={verdict} onAnother={onAnother} onReplay={onReplay} />
      )}

      {game.popup && game.screen === 'room' && (
        <TwistModal c={c} onClose={() => dispatch({ type: 'closePopup' })} />
      )}

      {/* Party without a live room (e.g. a dropped session) falls back to the lobby. */}
      {game.screen === 'party' && !liveRoom && (
        <Lobby
          game={game}
          progress={progress}
          name={name}
          room={null}
          inviteCode={inviteCode}
          onName={onName}
          onPickCase={pickCase}
          onPlaySolo={playSolo}
          onCreateRoom={onCreateRoom}
          onOpenParty={onOpenParty}
          onJoinRoom={onJoinRoom}
        />
      )}
    </div>
  );
}
