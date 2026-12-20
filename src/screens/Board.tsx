import type { Dispatch } from 'react';
import { claimOf, evidenceById, moodOf, stageOf, visibleSuspects, type Action, type GameState } from '../game/engine';
import { faceOf } from '../game/faces';
import type { CaseFile } from '../game/types';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

interface BoardProps {
  game: GameState;
  c: CaseFile;
  dispatch: Dispatch<Action>;
}

interface Link {
  key: string;
  tag: string;
  title: string;
  solid: boolean;
  color: string;
  focus: string;
}

export function Board({ game: g, c, dispatch }: BoardProps) {
  const visible = visibleSuspects(g, c);
  const has = (id: string) => g.found.includes(id);
  const ev = (id: string) => evidenceById(c, id);
  const linked = new Set<string>();

  const columns = visible.map((s) => {
    const st = stageOf(g, s);
    const links: Link[] = s.lies.slice(0, st).map((lie) => {
      linked.add(lie.breaks);
      return {
        key: lie.breaks,
        tag: 'BROKE A CLAIM',
        title: ev(lie.breaks)?.title ?? lie.breaks,
        solid: true,
        color: 'var(--accent-ink)',
        focus: lie.breaks,
      };
    });
    const open = claimOf(g, s);
    if (open) {
      links.push({
        key: `claim:${s.id}`,
        tag: st > 0 ? 'NEW CLAIM' : 'CLAIM TO CHECK',
        title: open,
        solid: false,
        color: 'var(--border)',
        focus: `claim:${s.id}`,
      });
    }
    // The weak evidence that points at the culprit once their story is fully cracked.
    if (s.id === c.culprit && st >= s.lies.length && has(c.weak)) {
      linked.add(c.weak);
      links.push({
        key: c.weak,
        tag: 'SUPPORTS THIS',
        title: ev(c.weak)?.title ?? c.weak,
        solid: false,
        color: 'var(--accent-ink)',
        focus: c.weak,
      });
    }
    return { s, st, links };
  });

  // A found, unlinked clue that contradicts a suspect's *current* open claim.
  const contradicts = new Map<string, string>();
  visible.forEach((s) => {
    const lie = s.lies[stageOf(g, s)];
    if (lie && has(lie.breaks) && !linked.has(lie.breaks)) contradicts.set(lie.breaks, s.name);
  });

  const loose = c.evidence.map((e, i) => ({ e, n: i + 1 })).filter(({ e }) => !linked.has(e.id));
  const strong = loose.filter(({ e }) => has(e.id) && contradicts.has(e.id));
  const rest = loose.filter(({ e }) => !(has(e.id) && contradicts.has(e.id)));

  let focused = { title: 'Clue locked', detail: 'Keep questioning the suspects to uncover this.' };
  if (g.focus.startsWith('claim:')) {
    const who = visible.find((s) => `claim:${s.id}` === g.focus);
    if (who) focused = { title: `${who.name} says`, detail: claimOf(g, who) || 'Nothing left to hide.' };
  } else if (has(g.focus)) {
    const e = ev(g.focus);
    if (e) focused = { title: e.title, detail: e.detail };
  }

  const clueCard = ({ e, n }: { e: CaseFile['evidence'][number]; n: number }) => {
    const found = has(e.id);
    const who = contradicts.get(e.id);
    const on = g.focus === e.id;
    return (
      <button
        key={e.id}
        type="button"
        className={`thread-card ${on ? 'pick' : ''} ${!found ? 'thread-locked' : ''} ${who ? 'thread-strong' : ''}`}
        aria-pressed={on}
        onClick={() => dispatch({ type: 'setFocus', id: e.id })}
      >
        <span className="thread-top">
          <span className="display thread-tag">CLUE {n}</span>
          {who && found && <span className="display thread-contra">CONTRADICTS {who.split(' ')[0].toUpperCase()}</span>}
        </span>
        <strong className={`display thread-title ${found ? '' : 'thread-q'}`}>{found ? e.title : '?'}</strong>
        <span className="muted small">{found ? 'Tap to read' : 'Locked'}</span>
      </button>
    );
  };

  return (
    <main id="main" tabIndex={-1} className="page-scroll">
      <div className="board">
        <div className="board-head">
          <div>
            <p className="eyebrow">EVIDENCE BOARD</p>
            <h1 className="display page-title">Every clue, every contradiction</h1>
            <p className="muted">Tap any clue or claim to read it in full. Gold clues clash with someone’s open claim.</p>
          </div>
          <div className="board-count stat-card">
            <strong className="display gold-text">
              {g.found.length}/{c.evidence.length}
            </strong>
            <span className="muted small">clues found</span>
          </div>
        </div>

        <div className="focus-bar">
          <div>
            <div className="display focus-title">{focused.title}</div>
            <p className="small">{focused.detail}</p>
          </div>
        </div>

        <div className="board-cols">
          {columns.map(({ s, st, links }) => (
            <section className="board-col" key={s.id}>
              <div className="board-col-head">
                <Avatar
                  face={faceOf(s.id)}
                  size={44}
                  mood={moodOf(g, s)}
                  ring={st > 0 ? 'var(--accent-ink)' : 'var(--edge)'}
                  label={`Portrait of ${s.name}`}
                />
                <div className="board-col-who">
                  <strong className="display">{s.name}</strong>
                  <span className="display board-badge" style={{ color: st > 0 ? 'var(--accent-ink)' : 'var(--ok)' }}>
                    {st > 0 ? 'CRACKED' : 'HOLDING'}
                  </span>
                </div>
              </div>
              <div className="board-links">
                {links.map((l) => (
                  <button
                    key={l.key}
                    type="button"
                    className={`link-card ${g.focus === l.focus ? 'pick' : ''} ${l.solid ? 'link-solid' : 'link-dashed'}`}
                    aria-pressed={g.focus === l.focus}
                    onClick={() => dispatch({ type: 'setFocus', id: l.focus })}
                  >
                    <span className="display link-tag" style={{ color: l.color }}>
                      {l.tag}
                    </span>
                    <span className="link-title">{l.title}</span>
                  </button>
                ))}
                {links.length === 0 && <p className="muted small">Nothing left to hide.</p>}
              </div>
            </section>
          ))}
        </div>

        {strong.length > 0 && (
          <>
            <h2 className="display board-section">Strong leads</h2>
            <div className="thread-grid">{strong.map(clueCard)}</div>
          </>
        )}

        <h2 className="display board-section">Loose threads</h2>
        <div className="thread-grid">{rest.map(clueCard)}</div>

        <div className="board-actions">
          <button type="button" className="btn btn-key btn-lg" onClick={() => dispatch({ type: 'goto', screen: 'room' })}>
            <Icon name="chat" size={18} />
            <span className="display">Back to chats</span>
          </button>
          <button type="button" className="btn btn-primary btn-lg" onClick={() => dispatch({ type: 'goto', screen: 'accuse' })}>
            MAKE ACCUSATION
          </button>
        </div>
      </div>
    </main>
  );
}
