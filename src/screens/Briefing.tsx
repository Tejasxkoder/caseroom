import type { CaseFile } from '../game/types';
import { faceOf } from '../game/faces';
import { Avatar } from '../ui/Avatar';

export function Briefing({ c, onStart, onBack }: { c: CaseFile; onStart: () => void; onBack: () => void }) {
  const visible = c.suspects.filter((s) => !s.hidden);

  return (
    <main id="main" tabIndex={-1} className="page-center">
      <article className="panel brief-panel pop">
        <div>
          <p className="eyebrow">MISSION BRIEFING / {c.file}</p>
          <h1 className="display brief-title">{c.title}</h1>
        </div>

        <p className="brief-intro">{c.intro}</p>

        <div className="timeline-grid">
          {c.timeline.map((t) => (
            <div className="timeline-beat" key={t.time}>
              <div className="display timeline-time">{t.time}</div>
              <div className="small">{t.text}</div>
            </div>
          ))}
        </div>

        <div className="brief-suspects">
          {visible.map((s) => (
            <div className="brief-suspect" key={s.id}>
              <Avatar face={faceOf(s.id)} size={48} label={`Portrait of ${s.name}`} />
              <div>
                <div className="display brief-suspect-name">{s.name}</div>
                <div className="small muted">{s.role}</div>
                <div className="small muted">{s.blurb}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="twist-warning">
          <strong className="display">YOUR MISSION:</strong> name the culprit and the one piece of evidence that proves
          it. Be warned: the first story twist changes the picture.
        </div>

        <div className="steps-grid">
          <div className="step-card">
            <div className="display step-title">1. ASK</div>
            <p className="small">Every suspect has a claim at the top of their chat. Question energy is limited, so read before you spend.</p>
          </div>
          <div className="step-card">
            <div className="display step-title">2. SHOW EVIDENCE</div>
            <p className="small">If a clue clashes with a claim, show it. A right proof is free and cracks the lie. A wrong proof costs 1 energy.</p>
          </div>
          <div className="step-card">
            <div className="display step-title">3. ACCUSE</div>
            <p className="small">Name the culprit and the proof that ties them to it. Catch every lie for three stars.</p>
          </div>
        </div>

        <div className="brief-actions">
          <button type="button" className="btn btn-key btn-lg" onClick={onBack}>
            <span className="display">Back to case list</span>
          </button>
          <button type="button" className="btn btn-primary btn-lg" onClick={onStart}>
            OPEN THE CASE
          </button>
        </div>
      </article>
    </main>
  );
}
