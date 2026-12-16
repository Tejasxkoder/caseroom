import { BRAND } from '../brand';
import { ENERGY, type Screen } from '../game/engine';
import { Icon } from './Icon';

const IN_GAME: Screen[] = ['room', 'board', 'accuse'];

export interface HeaderProps {
  screen: Screen;
  caseTitle: string;
  caseFile: string;
  rank?: string;
  xp?: number;
  xpPct?: number;
  left?: number;
  clock?: string;
  theme: 'light' | 'dark';
  soundOn: boolean;
  onBack: () => void;
  onToggleTheme: () => void;
  onToggleSound: () => void;
}

export function Header(p: HeaderProps) {
  const inGame = IN_GAME.includes(p.screen);
  const low = (p.left ?? 0) <= 4;

  return (
    <header className="topbar">
      {inGame ? (
        <>
          <button type="button" className="icon-btn" onClick={p.onBack} aria-label="Back to case list" title="Back to case list">
            <Icon name="arrowLeft" size={22} strokeWidth={2.6} />
          </button>
          <div className="topbar-title">
            <div className="display topbar-case">{p.caseTitle}</div>
            <div className="mono muted small">{p.caseFile}</div>
          </div>
        </>
      ) : (
        <div className="brand">
          <span className="brand-mark">
            <Icon name="search" size={20} strokeWidth={2.8} />
          </span>
          <span className="display brand-name">
            {BRAND.split[0]}
            <span className="brand-accent">{BRAND.split[1]}</span>
          </span>
        </div>
      )}

      <div className="topbar-spacer" />

      {inGame && (
        <div className="topbar-stats">
          <div className="stat-card xp-card" title="Detective rank and live case XP">
            <div className="stat-line">
              <strong className="display">{p.rank}</strong>
              <strong className="display gold-text">{p.xp} XP</strong>
            </div>
            <div className="xp-bar">
              <span className="xp-fill" style={{ width: `${p.xpPct ?? 0}%` }} />
            </div>
          </div>
          <div className="stat-card energy-card" title={`Question energy: ${p.left} of ${ENERGY} left`}>
            <div className="stat-line">
              <span className="display stat-label">Question energy</span>
              <strong className="display">
                {p.left}/{ENERGY}
              </strong>
            </div>
            <div className="pips" aria-hidden="true">
              {Array.from({ length: ENERGY }, (_, i) => (
                <span
                  key={i}
                  className="pip"
                  style={{ background: i < (p.left ?? 0) ? (low ? 'var(--accent-ink)' : 'var(--gold-fill)') : 'var(--line)' }}
                />
              ))}
            </div>
          </div>
          <div className="stat-card clock-card" title="Time left on the case clock">
            <Icon name="clock" size={18} strokeWidth={2.4} />
            <strong className="mono">{p.clock}</strong>
          </div>
        </div>
      )}

      <button
        type="button"
        className="icon-btn"
        onClick={p.onToggleSound}
        aria-label={p.soundOn ? 'Turn sound off' : 'Turn sound on'}
        title={p.soundOn ? 'Turn sound off' : 'Turn sound on'}
      >
        <Icon name={p.soundOn ? 'soundOn' : 'soundOff'} />
      </button>
      <button
        type="button"
        className="theme-toggle"
        onClick={p.onToggleTheme}
        role="switch"
        aria-checked={p.theme === 'dark'}
        aria-label={p.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        title={p.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      >
        <span className="knob" style={{ left: p.theme === 'dark' ? 39 : 3 }}>
          <Icon name={p.theme === 'dark' ? 'moon' : 'sun'} size={20} />
        </span>
      </button>
    </header>
  );
}
