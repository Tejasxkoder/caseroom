import { useEffect, useReducer, useRef, useState } from 'react';
import { playSound, stopSound, type SoundName } from './game/audio';
import { DEFAULT_CASE_ID, getCase } from './game/cases';
import {
  createGame,
  evaluateVerdict,
  formatClock,
  gameReducer,
  liveScore,
  stageOf,
  suspectById,
  timeLeftSeconds,
  type GameState,
  type Screen,
} from './game/engine';
import {
  ROOM_CODE_PATTERN,
  createRoom,
  joinRoom,
  type Room,
} from './game/room';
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
  const [game, dispatch] = useReducer(gameReducer, undefined, () => createGame(DEFAULT_CASE_ID));
  const c = getCase(game.caseId);

  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [soundOn, setSoundOn] = useState<boolean>(() => loadSound());
  const [name, setName] = useState<string>(() => loadName());
  const [progress, setProgress] = useState<Progress>(() => loadProgress());
  const [room, setRoom] = useState<Room | null>(null);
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

  /* ------------------------------ actions ------------------------------ */

  const goLobby = () => dispatch({ type: 'pickCase', caseId: game.caseId });

  const pickCase = (id: string) => dispatch({ type: 'pickCase', caseId: id });

  const playSolo = () => {
    dispatch({ type: 'pickCase', caseId: game.caseId });
    dispatch({ type: 'goto', screen: 'brief' });
    cue('open');
  };

  const onCreateRoom = () => {
    setRoom(createRoom(me, true));
    dispatch({ type: 'goto', screen: 'party' });
  };

  const onJoinRoom = (code: string): string | null => {
    if (!ROOM_CODE_PATTERN.test(code)) return 'Enter a room code like KX7Q-2M.';
    setRoom(joinRoom(me, code));
    dispatch({ type: 'goto', screen: 'party' });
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

  const onPartyStart = () => {
    cue('open');
    dispatch({ type: 'goto', screen: 'brief' });
  };

  const onLeaveRoom = () => {
    setRoom(null);
    dispatch({ type: 'pickCase', caseId: game.caseId });
  };

  const onAnother = () => goLobby();

  const onReplay = () => {
    dispatch({ type: 'pickCase', caseId: game.caseId });
    dispatch({ type: 'goto', screen: 'brief' });
    cue('open');
  };

  /* ------------------------------ render ------------------------------ */

  const verdict = game.screen === 'verdict' ? evaluateVerdict(game, c) : null;
  const inGameShell = game.screen === 'room' || game.screen === 'board' || game.screen === 'accuse';

  const screenForHeader: Screen = game.screen;
  const squad = {
    label: room ? `Room ${room.code}` : 'Solo game',
    members: room ? room.members.map((m) => m.name) : [me],
  };

  return (
    <div className={`app ${inGameShell ? 'app-game' : ''}`}>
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

      {game.screen === 'lobby' && (
        <Lobby
          game={game}
          progress={progress}
          name={name}
          room={room}
          onName={onName}
          onPickCase={pickCase}
          onPlaySolo={playSolo}
          onCreateRoom={onCreateRoom}
          onOpenParty={onOpenParty}
          onJoinRoom={onJoinRoom}
        />
      )}

      {game.screen === 'party' && room && (
        <Party
          room={room}
          caseTitle={c.title}
          caseHook={c.hook}
          started={game.started}
          onRoom={setRoom}
          onStart={onPartyStart}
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

      {/* Party without a room (e.g. after a reload) falls back to the lobby. */}
      {game.screen === 'party' && !room && (
        <Lobby
          game={game}
          progress={progress}
          name={name}
          room={null}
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

export type { GameState };
