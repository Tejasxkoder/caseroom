import type { CaseFile } from '../game/types';
import { faceOf } from '../game/faces';
import { Avatar } from './Avatar';

export function TwistModal({ c, onClose }: { c: CaseFile; onClose: () => void }) {
  const newSuspects = c.suspects.filter((s) => s.hidden);
  const clues = c.twist.give
    .map((id) => c.evidence.find((e) => e.id === id))
    .filter((e): e is NonNullable<typeof e> => !!e);

  return (
    <div className="twist-backdrop">
      <div className="twist-panel pop" role="dialog" aria-modal="true" aria-labelledby="twist-title">
        <p className="eyebrow">PLOT TWIST</p>
        <h2 id="twist-title" className="display twist-title">
          {c.twist.title}
        </h2>
        <p className="twist-text">{c.twist.text}</p>

        {newSuspects.length > 0 && (
          <div className="twist-new">
            <p className="eyebrow gold-text">NEW SUSPECT</p>
            {newSuspects.map((s) => (
              <div className="twist-suspect" key={s.id}>
                <Avatar face={faceOf(s.id)} size={44} label={`Portrait of ${s.name}`} />
                <div>
                  <strong className="display">{s.name}</strong>
                  <div className="muted small">{s.role}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {clues.length > 0 && (
          <div className="twist-clues">
            <p className="eyebrow gold-text">NEW CLUE{clues.length > 1 ? 'S' : ''}</p>
            <ul>
              {clues.map((e) => (
                <li key={e.id}>
                  <strong className="display">{e.title}</strong>
                  <span className="muted small"> {e.detail}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="muted small">
          Old suspects now have new questions. Two locked threads are open. Check the board for the new picture.
        </p>
        <button type="button" className="btn btn-primary btn-lg twist-close" onClick={onClose} autoFocus>
          KEEP DIGGING
        </button>
      </div>
    </div>
  );
}
