import { useState } from 'react';
import { BRAND } from '../brand';
import { CASES, getCase } from '../game/cases';
import { ENERGY, type GameState } from '../game/engine';
import { faceOf } from '../game/faces';
import { MAX_PLAYERS, type Room } from '../game/room';
import type { Progress } from '../game/storage';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

interface LobbyProps {
  game: GameState;
  progress: Progress;
  name: string;
  room: Room | null;
  /** Room code from a `?room=` invite link, when the page was opened from one. */
  inviteCode?: string | null;
  /** False while a live room's host is the only one who may change the selected case. */
  canPickCase?: boolean;
  onName: (v: string) => void;
  onPickCase: (id: string) => void;
  onPlaySolo: () => void;
  onCreateRoom: () => void;
  onOpenParty: () => void;
  /** Returns an error message, or null if the room was joined. */
  onJoinRoom: (code: string) => string | null;
}

export function Lobby(p: LobbyProps) {
  const [joinOpen, setJoinOpen] = useState(() => !!p.inviteCode);
  const [code, setCode] = useState(() => p.inviteCode ?? '');
  const [joinError, setJoinError] = useState('');

  const submitJoin = () => {
    const err = p.onJoinRoom(code);
    if (err) setJoinError(err);
  };

  return (
    <main id="main" tabIndex={-1} className="lobby">
      <section className="lobby-hero">
        <p className="eyebrow">{BRAND.kind}</p>
        <h1 className="display lobby-h1">
          Everyone is hiding something.
          <br />
          <span className="accent-text">Only one did it.</span>
        </h1>
        <p className="lobby-pitch">{BRAND.pitch}</p>

        <div className="lobby-stats">
          <div className="stat-tile">
            <div className="display stat-num">{CASES.length}</div>
            <div className="muted small">cases with a twist</div>
          </div>
          <div className="stat-tile">
            <div className="display stat-num">2</div>
            <div className="muted small">acts, then everything flips</div>
          </div>
          <div className="stat-tile">
            <div className="display stat-num">{ENERGY}</div>
            <div className="muted small">energy to spend</div>
          </div>
        </div>

        <div className="id-card">
          <label htmlFor="player" className="display label">
            Your detective name
          </label>
          <input
            id="player"
            className="input"
            type="text"
            placeholder="Enter your name"
            maxLength={14}
            value={p.name}
            onChange={(e) => p.onName(e.target.value)}
          />

          {!joinOpen ? (
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setJoinOpen(true);
                setJoinError('');
              }}
            >
              Joining a friend? Enter the room code
            </button>
          ) : (
            <div className="join-wrap">
              {p.inviteCode && (
                <p className="small muted">
                  Invite link for room <strong className="mono">{p.inviteCode}</strong>. Pick a detective name and join.
                </p>
              )}
              <label htmlFor="code" className="small muted">
                Room code
              </label>
              <div className="join-row">
                <input
                  id="code"
                  className="input mono"
                  type="text"
                  placeholder="KX7Q-2M"
                  maxLength={7}
                  autoFocus={!!p.inviteCode}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase().slice(0, 7));
                    setJoinError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitJoin();
                  }}
                />
                <button type="button" className="btn btn-key" onClick={submitJoin}>
                  <span className="display">Join squad</span>
                </button>
              </div>
              {joinError && (
                <div role="alert" className="error-text">
                  {joinError}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="lobby-cases panel">
        <div className="lobby-cases-head">
          <h2 className="display lobby-h2">Select your case</h2>
          <span className="muted small">
            {p.canPickCase === false
              ? 'The host picks the case for the room.'
              : p.room
                ? 'Pick a file for the room. Each one plays in about 10 minutes.'
                : 'Pick a file. Each one plays in about 10 minutes.'}
          </span>
        </div>

        <div className="case-grid">
          {CASES.map((c, i) => {
            const isSelected = c.id === p.game.caseId;
            const best = p.progress[c.id];
            const faces = c.suspects.filter((s) => !s.hidden).map((s) => faceOf(s.id));
            const locked = p.canPickCase === false;
            return (
              <button
                key={c.id}
                type="button"
                className={`case-card ${isSelected ? 'case-card-on' : ''} ${locked ? 'case-card-locked' : ''}`}
                aria-pressed={isSelected}
                aria-disabled={locked}
                onClick={() => {
                  if (!locked) p.onPickCase(c.id);
                }}
              >
                <span className="case-top">
                  <span className="display case-level">CASE {String(i + 1).padStart(2, '0')}</span>
                  {best ? (
                    <span className="case-solved">
                      SOLVED {'★'.repeat(best.stars)}
                      {'☆'.repeat(3 - best.stars)}
                    </span>
                  ) : (
                    <span className="case-mark">{isSelected ? 'SELECTED' : ''}</span>
                  )}
                </span>
                <strong className="display case-title">{c.title}</strong>
                <span className="case-hook">{c.hook}</span>
                <span className="case-foot">
                  <span className="face-row">
                    {faces.map((f, k) => (
                      <Avatar key={k} face={f} size={32} />
                    ))}
                  </span>
                  <span className="muted small">{c.mood}</span>
                </span>
              </button>
            );
          })}
        </div>

        {p.room ? (
          <div className="lobby-cta">
            <div className="room-banner">
              You are in room <strong className="mono">{p.room.code}</strong> with {p.room.members.length} of {MAX_PLAYERS} players
            </div>
            <div className="cta-row">
              <button type="button" className="btn btn-primary btn-lg cta-grow" onClick={p.onOpenParty}>
                OPEN WAITING ROOM
              </button>
              <button type="button" className="btn btn-key cta-side" onClick={p.onPlaySolo}>
                <span className="display">Play solo</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="lobby-cta">
            <div className="cta-row">
              <button type="button" className="btn btn-primary btn-lg cta-grow" onClick={p.onPlaySolo}>
                PLAY SOLO
              </button>
              <button type="button" className="btn btn-key cta-side" onClick={p.onCreateRoom}>
                <span className="display">
                  <Icon name="squad" size={18} /> Create a room
                </span>
              </button>
            </div>
            <p className="muted small lobby-note">
              Solo: {getCase(p.game.caseId).title}. Rooms are live — create one and share the code with a friend.
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
