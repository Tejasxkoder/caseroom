import { useState } from 'react';
import { BRAND } from '../brand';
import type { Verdict as VerdictResult, GameState } from '../game/engine';
import { faceOf } from '../game/faces';
import type { CaseFile } from '../game/types';
import { Avatar } from '../ui/Avatar';
import { Icon, Star } from '../ui/Icon';

interface VerdictProps {
  game: GameState;
  c: CaseFile;
  verdict: VerdictResult;
  onAnother: () => void;
  onReplay: () => void;
}

const CONFETTI = ['#D99A1E', '#C23B4E', '#2F8F6B', '#3E6AB0'];

export function Verdict({ game: g, c, verdict: v, onAnother, onReplay }: VerdictProps) {
  const [copyMsg, setCopyMsg] = useState('');
  const confetti = v.correct
    ? Array.from({ length: 28 }, (_, i) => ({
        x: (i * 37) % 100,
        color: CONFETTI[i % 4],
        delay: ((i * 7) % 12) / 10,
      }))
    : [];

  const copyResult = () => {
    const text = [
      `${BRAND.name} — ${c.file}: ${c.title}`,
      v.correct ? `CASE CLOSED — ${'★'.repeat(v.stars)}${'☆'.repeat(3 - v.stars)}` : v.title,
      `Score: ${v.totalXp} XP`,
      ...v.xpRows.map((r) => `${r.label}: ${r.value}`),
    ].join('\n');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => setCopyMsg('Result copied.'),
        () => setCopyMsg('Copy is blocked here.'),
      );
    } else setCopyMsg('Copy is blocked here.');
  };

  return (
    <main id="main" tabIndex={-1} className="page-scroll verdict">
      {confetti.length > 0 && (
        <div className="confetti" aria-hidden="true">
          {confetti.map((p, i) => (
            <span key={i} className="confetti-bit" style={{ left: `${p.x}%`, background: p.color, animationDelay: `${p.delay}s` }} />
          ))}
        </div>
      )}

      <div className="verdict-inner">
        <div className="stars" role="img" aria-label={`${v.stars} of 3 stars`}>
          {[0, 1, 2].map((i) => (
            <Star key={i} size={i === 1 ? 76 : 58} fill={i < v.stars} delay={0.2 + i * 0.3} />
          ))}
        </div>

        <h1 className={`display verdict-title ${v.correct ? 'win' : 'lose'}`}>{v.title}</h1>
        <p className="verdict-sub">{v.sub}</p>

        <div className="verdict-grid">
          <section className="panel verdict-card">
            <h2 className="display card-h">Score card</h2>
            {v.xpRows.map((r) => (
              <div className="xp-row" key={r.label}>
                <span>{r.label}</span>
                <strong className="display">{r.value}</strong>
              </div>
            ))}
            <div className="xp-row xp-total">
              <span className="display">TOTAL SCORE</span>
              <strong className="display gold-text">{v.totalXp} XP</strong>
            </div>
            <div className="verdict-actions">
              <button type="button" className="btn btn-primary btn-lg" onClick={onAnother}>
                PLAY ANOTHER CASE
              </button>
              <button type="button" className="btn btn-key" onClick={onReplay}>
                <span className="display">Replay this case</span>
              </button>
              <button type="button" className="btn btn-key" onClick={copyResult}>
                <Icon name="copy" size={16} />
                <span className="display">Copy result</span>
              </button>
            </div>
            <div role="status" className="muted small">
              {copyMsg}
            </div>
          </section>

          <section className="panel verdict-card">
            <h2 className="display card-h">Badges</h2>
            <div className="badge-grid">
              {v.badges.map((b) => (
                <div key={b.name} className={`badge-card ${b.on ? 'badge-on' : ''}`}>
                  <div className="badge-top">
                    <strong className="display">{b.name}</strong>
                    <span className="display badge-state" style={{ color: b.on ? 'var(--gold)' : 'var(--muted)' }}>
                      {b.on ? 'UNLOCKED' : 'LOCKED'}
                    </span>
                  </div>
                  <span className="small muted">{b.desc}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="panel verdict-card reveal">
          <div className="reveal-head">
            <Avatar face={faceOf(c.culprit)} size={72} label={`Portrait of ${v.culpritName}`} />
            <div>
              <h2 className="display card-h">What really happened</h2>
              <p className="muted small">
                The culprit was <strong>{v.culpritName}</strong>. Three of the facts nobody told you:
              </p>
            </div>
          </div>
          {c.reveal.map((para, i) => (
            <p key={i} className="reveal-p">
              {para}
            </p>
          ))}
          <div className="secrets">
            <h3 className="display card-h small-h">Secrets you never found out</h3>
            <ul>
              {c.secrets.map((s, i) => (
                <li key={i}>
                  <strong>{s.who}:</strong> {s.text}
                </li>
              ))}
            </ul>
          </div>
          <p className="muted small">
            This run: {g.caught.length} lies caught · {g.found.length}/{c.evidence.length} clues found · {g.left} energy
            left.
          </p>
        </section>
      </div>
    </main>
  );
}
