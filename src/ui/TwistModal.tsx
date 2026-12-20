import { useEffect, useRef } from 'react';
import type { CaseFile } from '../game/types';
import { faceOf } from '../game/faces';
import { Avatar } from './Avatar';

export function TwistModal({ c, onClose }: { c: CaseFile; onClose: () => void }) {
  const newSuspects = c.suspects.filter((s) => s.hidden);
  const clues = c.twist.give
    .map((id) => c.evidence.find((e) => e.id === id))
    .filter((e): e is NonNullable<typeof e> => !!e);

  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0);
      if (focusable.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !panel.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, []);

  return (
    <div className="twist-backdrop">
      <div
        ref={panelRef}
        className="twist-panel pop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="twist-title"
        aria-describedby="twist-desc"
        tabIndex={-1}
      >
        <p className="eyebrow">PLOT TWIST</p>
        <h2 id="twist-title" className="display twist-title">
          {c.twist.title}
        </h2>
        <p id="twist-desc" className="twist-text">
          {c.twist.text}
        </p>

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
        <button ref={closeRef} type="button" className="btn btn-primary btn-lg twist-close" onClick={onClose}>
          KEEP DIGGING
        </button>
      </div>
    </div>
  );
}
