import { useState } from 'react';
import { SEAT_COLORS, addBot, markMeReady, MAX_PLAYERS, type Room } from '../game/room';
import { Icon } from '../ui/Icon';

interface PartyProps {
  room: Room;
  caseTitle: string;
  caseHook: string;
  started: boolean;
  onRoom: (room: Room) => void;
  onStart: () => void;
  onLeave: () => void;
  onChangeCase: () => void;
}

export function Party(props: PartyProps) {
  const { room } = props;
  const [copyStatus, setCopyStatus] = useState('');
  const me = room.members.find((m) => m.you);
  const meReady = !!me?.ready;

  let actionLabel = 'START CASE';
  if (!room.isHost) actionLabel = meReady ? 'ENTER CASE' : 'I AM READY';
  if (props.started) actionLabel = 'BACK TO CASE';

  const seats = [
    ...room.members.map((m, i) => ({
      key: m.name + i,
      filled: true,
      initial: m.name.charAt(0).toUpperCase(),
      color: SEAT_COLORS[i % SEAT_COLORS.length],
      name: m.you && m.name !== 'You' ? `${m.name} (you)` : m.name,
      border: m.you ? 'var(--gold-fill)' : 'var(--edge)',
      tag: m.host ? 'HOST' : m.bot ? 'PRACTICE BOT' : m.ready ? 'READY' : 'NOT READY',
      tagColor: m.host ? 'var(--gold)' : m.bot ? 'var(--muted)' : m.ready ? 'var(--ok)' : 'var(--muted)',
    })),
    ...Array.from({ length: Math.max(0, MAX_PLAYERS - room.members.length) }, (_, i) => ({
      key: `empty-${i}`,
      filled: false,
      initial: '',
      color: '',
      name: '',
      border: '',
      tag: '',
      tagColor: '',
    })),
  ];

  const copyCode = () => {
    const fail = () => setCopyStatus('Copy is blocked here. Select the code and copy it.');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(room.code).then(
        () => setCopyStatus('Code copied. Send it to your friends.'),
        fail,
      );
    } else fail();
  };

  const onAction = () => {
    if (props.started) {
      props.onStart();
    } else if (!room.isHost && !meReady) {
      props.onRoom(markMeReady(room));
    } else {
      props.onStart();
    }
  };

  return (
    <main className="page-center">
      <article className="panel party-panel pop">
        <div className="party-head">
          <div>
            <p className="eyebrow">WAITING ROOM</p>
            <h1 className="display page-title">{room.isHost ? 'Gather your squad' : 'You joined the room'}</h1>
            <p className="muted">
              {room.isHost
                ? 'Share the code. Start when your friends are in.'
                : 'The host picks the case and starts it.'}
            </p>
          </div>
          <div className="pill-gold display">
            {room.members.length}/{MAX_PLAYERS} players
          </div>
        </div>

        <div className="code-box">
          <div>
            <div className="display code-label">ROOM CODE</div>
            <div className="mono code-value">{room.code}</div>
          </div>
          <button type="button" className="btn btn-primary" onClick={copyCode}>
            <Icon name="copy" size={18} /> COPY CODE
          </button>
          <div role="status" className="code-status">
            {copyStatus}
          </div>
        </div>

        <div className="seat-grid">
          {seats.map((s) =>
            s.filled ? (
              <div className="seat seat-filled pop" key={s.key} style={{ borderColor: s.border }}>
                <span className="seat-initial display" style={{ background: s.color }}>
                  {s.initial}
                </span>
                <div className="display seat-name">{s.name}</div>
                <div className="display seat-tag" style={{ color: s.tagColor }}>
                  {s.tag}
                </div>
              </div>
            ) : (
              <div className="seat seat-empty" key={s.key}>
                <span className="display seat-q">?</span>
                <span className="small">Waiting for player</span>
              </div>
            ),
          )}
        </div>

        <div className="party-cards">
          <div className="info-card" aria-live="polite">
            <div className="display info-title">Room activity</div>
            {room.log.slice(-3).map((line, i) => (
              <div className="small muted" key={i}>
                {line}
              </div>
            ))}
          </div>
          <div className="info-card">
            <div className="eyebrow gold-text">SELECTED CASE</div>
            <div className="display info-case">{props.caseTitle}</div>
            <div className="muted small">{props.caseHook}</div>
            {room.isHost && !props.started && (
              <button type="button" className="btn btn-key btn-sm" onClick={props.onChangeCase}>
                <span className="display">Change case</span>
              </button>
            )}
          </div>
        </div>

        <div className="party-note">
          <span className="small muted">
            Practice room: no server yet, so friends are simulated. Live online rooms come with the live-server phase.
          </span>
          {room.members.length < MAX_PLAYERS && (
            <button type="button" className="btn btn-key btn-sm" onClick={() => props.onRoom(addBot(room))}>
              <Icon name="userPlus" size={16} />
              <span className="display">Add practice detective</span>
            </button>
          )}
        </div>

        <div className="party-actions">
          <button type="button" className="btn btn-key btn-lg" onClick={props.onLeave}>
            <span className="display">Leave room</span>
          </button>
          <button type="button" className="btn btn-primary btn-lg" onClick={onAction}>
            {actionLabel}
          </button>
        </div>
      </article>
    </main>
  );
}
