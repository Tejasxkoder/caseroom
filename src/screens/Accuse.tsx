import type { Dispatch } from 'react';
import { isEvidenceUsed, moodOf, visibleSuspects, type Action, type GameState } from '../game/engine';
import { faceOf } from '../game/faces';
import type { CaseFile } from '../game/types';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

interface AccuseProps {
  game: GameState;
  c: CaseFile;
  dispatch: Dispatch<Action>;
  /** Validates, plays the cue and locks the accusation. */
  onLock: () => void;
}

export function Accuse({ game: g, c, dispatch, onLock }: AccuseProps) {
  const visible = visibleSuspects(g, c);
  const found = c.evidence.filter((e) => g.found.includes(e.id));
  const ready = !!g.accused && !!g.proof;
  const proofDetail =
    g.proof && g.found.includes(g.proof)
      ? (c.evidence.find((e) => e.id === g.proof)?.detail ?? '')
      : 'Tap a clue to read it here before you lock it in.';
  const hint = ready
    ? 'This cannot be changed after the reveal.'
    : g.tried
      ? 'Pick one suspect and one proof first.'
      : 'Choose a suspect and a proof.';

  return (
    <main id="main" tabIndex={-1} className="page-scroll">
      <div className="accuse">
        <p className="eyebrow">FINAL ACCUSATION</p>
        <h1 className="display page-title big">{c.question}</h1>

        {!g.twisted && (
          <div className="warn-bar">
            <Icon name="bolt" size={18} />
            <span>
              You have not hit the plot twist yet. You can still accuse now — but the story may be hiding something.
            </span>
          </div>
        )}

        <section>
          <h2 className="display section-title">1. Who did it?</h2>
          <div className="accuse-grid">
            {visible.map((s) => {
              const on = g.accused === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`accuse-card ${on ? 'pick' : ''}`}
                  aria-pressed={on}
                  onClick={() => dispatch({ type: 'chooseAccused', id: s.id })}
                >
                  <Avatar face={faceOf(s.id)} size={56} mood={moodOf(g, s)} label={`Portrait of ${s.name}`} />
                  <strong className="display accuse-name">{s.name}</strong>
                  <span className="muted small">{s.role}</span>
                  <span className={`display accuse-mark ${on ? 'gold-text' : 'muted'}`}>
                    {on ? 'YOUR PICK' : 'Tap to accuse'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h2 className="display section-title">2. What proves it?</h2>
          <div className="accuse-proofs">
            {found.map((e) => {
              const on = g.proof === e.id;
              const cracked = isEvidenceUsed(g, c, e.id);
              return (
                <button
                  key={e.id}
                  type="button"
                  className={`proof-card ${on ? 'proof-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => dispatch({ type: 'chooseProof', id: e.id })}
                >
                  <span className="proof-check">{on ? <Icon name="check" size={14} strokeWidth={3} /> : null}</span>
                  <span className="proof-body">
                    <strong className="display">{e.title}</strong>
                    <span className="small muted">{cracked ? 'Cracked a lie' : 'Has not cracked a lie yet'}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="proof-detail">
            <span className="eyebrow muted">SELECTED CLUE</span>
            <p>{proofDetail}</p>
          </div>
        </section>

        <div className="accuse-actions">
          <button type="button" className="btn btn-key btn-lg" onClick={() => dispatch({ type: 'goto', screen: 'room' })}>
            <span className="display">Back to chats</span>
          </button>
          <div className="accuse-lock">
            <button type="button" className="btn btn-primary btn-xl" onClick={onLock}>
              LOCK ACCUSATION
            </button>
            <span className="muted small">{hint}</span>
          </div>
        </div>
      </div>
    </main>
  );
}
