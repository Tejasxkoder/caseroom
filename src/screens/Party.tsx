import { useState } from 'react';
import { inviteLink } from '../game/invite';
import { MAX_PLAYERS, SEAT_COLORS, type Room } from '../game/room';
import { Icon } from '../ui/Icon';

interface PartyProps {
  room: Room;
  caseTitle: string;
  caseHook: string;
  /** True once the host has started the case for the room. */
  roomStarted: boolean;
  /** True once this player has opened their own copy of the case. */
  myCaseStarted: boolean;
  onReady: () => void;
  onHostStart: () => void;
  onBackToCase: () => void;
  onOpenBriefing: () => void;
  onLeave: () => void;
  onChangeCase: () => void;
}

export function Party(props: PartyProps) {
  const { room } = props;
  const [copyStatus, setCopyStatus] = useState('');
  const me = room.members.find((m) => m.you);
  const meReady = !!me?.ready;

  let actionLabel = 'START CASE';
  let actionDisabled = false;
  let onAction: () => void = props.onHostStart;

  if (props.roomStarted) {
    actionLabel = props.myCaseStarted ? 'BACK TO CASE' : 'OPEN THE CASE';
    onAction = props.myCaseStarted ? props.onBackToCase : props.onOpenBriefing;
  } else if (!room.isHost) {
    if (meReady) {
      actionLabel = 'WAITING FOR HOST…';
      actionDisabled = true;
      onAction = () => {};
    } else {
      actionLabel = 'I AM READY';
      onAction = props.onReady;
    }
  }

  const seats = [
    ...room.members.map((m, i) => {
      const offline = m.connected === false;
      let tag = m.ready ? 'READY' : 'NOT READY';
      if (offline) tag = 'OFFLINE';
      else if (m.host) tag = 'HOST';
      let tagColor = m.ready ? 'var(--ok)' : 'var(--muted)';
      if (offline) tagColor = 'var(--muted)';
      else if (m.host) tagColor = 'var(--gold)';
      return {
        key: m.name + i,
        filled: true,
        initial: m.name.charAt(0).toUpperCase(),
        color: offline ? 'var(--muted)' : SEAT_COLORS[i % SEAT_COLORS.length],
        name: m.you && m.name !== 'You' ? `${m.name} (you)` : m.name,
        border: m.you ? 'var(--gold-fill)' : 'var(--edge)',
        tag,
        tagColor,
      };
    }),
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

  const copyInvite = () => {
    const link = inviteLink(window.location.origin, window.location.pathname, room.code);
    const fail = () => setCopyStatus('Copy is blocked here. Copy the invite link from the address bar.');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(
        () => setCopyStatus('Invite link copied. Send it to your friends.'),
        fail,
      );
    } else fail();
  };

  return (
    <main id="main" tabIndex={-1} className="page-center">
      <article className="panel party-panel pop">
        <div className="party-head">
          <div>
            <p className="eyebrow">WAITING ROOM</p>
            <h1 className="display page-title">{room.isHost ? 'Gather your squad' : 'You joined the room'}</h1>
            <p className="muted">
              {props.roomStarted
                ? 'The case is running. New players can still join with the same code.'
                : room.isHost
                  ? 'Share the code. Start when your friends are in.'
                  : 'The host picks the case and starts it. Mark yourself ready while you wait.'}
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
          <div className="code-actions">
            <button type="button" className="btn btn-primary" onClick={copyCode}>
              <Icon name="copy" size={18} /> COPY CODE
            </button>
            <button type="button" className="btn btn-key" onClick={copyInvite}>
              <Icon name="copy" size={18} /> COPY INVITE LINK
            </button>
          </div>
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
            {room.isHost && !props.roomStarted && (
              <button type="button" className="btn btn-key btn-sm" onClick={props.onChangeCase}>
                <span className="display">Change case</span>
              </button>
            )}
          </div>
        </div>

        <div className="party-note">
          <span className="small muted">
            Live room: every detective gets their own private case screen with 20 energy. Help each other in the Feed chat — clues and caught lies stay private.
          </span>
        </div>

        <div className="party-actions">
          <button type="button" className="btn btn-key btn-lg" onClick={props.onLeave}>
            <span className="display">Leave room</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={onAction}
            disabled={actionDisabled}
          >
            {actionLabel}
          </button>
        </div>
      </article>
    </main>
  );
}
