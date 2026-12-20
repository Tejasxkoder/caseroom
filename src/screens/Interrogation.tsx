import { useEffect, useRef, useState, type Dispatch, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  ENERGY,
  claimOf,
  composureOf,
  foundEvidence,
  isEvidenceUsed,
  isQuestionReady,
  moodOf,
  stageOf,
  stamp,
  visibleSuspects,
  type Action,
  type ChatMsg,
  type GameState,
  type Tab,
} from '../game/engine';
import { faceOf } from '../game/faces';
import { SEAT_COLORS } from '../game/room';
import type { CaseFile, Question } from '../game/types';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

const TAB_ORDER: Tab[] = ['goals', 'evidence', 'notes'];

interface InterrogationProps {
  game: GameState;
  c: CaseFile;
  squad: { label: string; members: string[]; inRoom: boolean };
  dispatch: Dispatch<Action>;
  /** Plays the cue + presents evidence. */
  onPresent: (evidenceId: string) => void;
  onAsk: (q: Question) => void;
  onSelect: (suspectId: string) => void;
  /** Sends a message to the squad feed. */
  onSquadMessage: (text: string) => void;
}

export function Interrogation({
  game: g,
  c,
  squad,
  dispatch,
  onPresent,
  onAsk,
  onSelect,
  onSquadMessage,
}: InterrogationProps) {
  const visible = visibleSuspects(g, c);
  const cur = visible.find((s) => s.id === g.active) ?? visible[0];
  const stage = stageOf(g, cur);
  const claim = claimOf(g, cur);
  const composure = composureOf(g, cur);
  const mood = moodOf(g, cur);
  const openedAt = g.startedAt ? stamp(new Date(g.startedAt)) : '';
  const compColor = stage > 0 ? 'var(--accent-ink)' : 'var(--ok)';

  const scrollRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const msgCount = g.extra[cur.id]?.length ?? 0;

  // Escape closes the evidence picker or help, and "/" jumps to the suspect search.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (g.picking) {
          e.preventDefault();
          dispatch({ type: 'closePicker' });
        } else if (g.help) {
          e.preventDefault();
          dispatch({ type: 'toggleHelp' });
        }
        return;
      }
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      e.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch, g.help, g.picking]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgCount, cur.id, g.coachDone, g.help, g.picking]);

  const query = g.search.trim().toLowerCase();
  const people = visible.map((s) => {
    const thread: ChatMsg[] = [{ type: 'a', who: s.name, text: s.open, time: openedAt }, ...(g.extra[s.id] ?? [])];
    const spoken = thread.filter((m) => m.type !== 'sys');
    const last = spoken[spoken.length - 1];
    const isNew = !!s.hidden && (g.extra[s.id]?.length ?? 0) === 0 && !(g.screen === 'room' && s.id === cur.id);
    const st = stageOf(g, s);
    const holding = st === 0;
    return {
      s,
      st,
      isNew,
      ring: isNew ? 'var(--gold-fill)' : holding ? 'var(--ok)' : 'var(--accent-ink)',
      preview: (last.type === 'q' ? 'You: ' : '') + last.text,
      time: last.time ?? '',
      composure: composureOf(g, s),
      badge: isNew ? 'NEW SUSPECT' : holding ? 'HOLDING' : 'CRACKED',
      badgeColor: isNew ? 'var(--gold)' : holding ? 'var(--ok)' : 'var(--accent-ink)',
      searchText: `${s.name} ${s.role} ${thread.map((m) => m.text).join(' ')}`.toLowerCase(),
      active: g.screen === 'room' && s.id === cur.id,
    };
  });
  const contacts = people.filter((p) => !query || p.searchText.includes(query));

  const messages: ChatMsg[] = [{ type: 'a', who: cur.name, text: cur.open, time: openedAt }, ...(g.extra[cur.id] ?? [])];
  const available = cur.qs.filter((q) => !g.asked.includes(q.id) && isQuestionReady(g, cur, q));

  const canProve = !!claim && g.left > 0;
  const usableEvidence = g.found
    .map((id) => c.evidence.find((e) => e.id === id))
    .filter((e): e is NonNullable<typeof e> => !!e && !isEvidenceUsed(g, c, e.id));
  const usableList = canProve ? usableEvidence : [];
  let noUsableText = 'No unused clues left. Ask more questions to find new ones.';
  if (!claim) noUsableText = 'This story has already collapsed. There is nothing left to prove here.';
  else if (g.left < 1) noUsableText = 'Out of energy. You need at least 1 energy to show evidence. Time to accuse.';

  // --- Goals tab data ---
  const totalLies = c.suspects.reduce((n, s) => n + s.lies.length, 0);
  const lies = g.caught.length;
  const talked = visible.filter((s) => (g.extra[s.id]?.length ?? 0) > 0).length;
  const goals: { label: string; reward: string; done: boolean; locked?: boolean; hint?: string }[] = [
    { label: `Question every suspect (${talked}/${visible.length})`, reward: 'Hear every side', done: talked === visible.length },
    g.twisted
      ? { label: `Plot twist: ${c.twist.title}`, reward: 'The story just changed', done: true }
      : {
          label: `Catch ${c.twist.after} lies (${Math.min(lies, c.twist.after)}/${c.twist.after})`,
          reward: 'Something is not adding up',
          done: false,
        },
    {
      label: `Collect the clues (${g.found.length}/${c.evidence.length})`,
      reward: '+50 XP per unlocked clue',
      done: g.found.length === c.evidence.length,
    },
    {
      label: `Catch every lie (${lies}/${totalLies})`,
      reward: '+150 XP each',
      done: lies === totalLies,
      locked: !g.twisted,
      hint: `Catch ${c.twist.after} lies to unlock`,
    },
    { label: 'Name the culprit', reward: '+300 XP', done: false, locked: !g.twisted, hint: 'Dig deeper to unlock' },
  ];
  const doneCount = goals.filter((o) => o.done && !o.locked).length;

  const foundList = foundEvidence(g, c);

  // --- Notebook tabs: roving tab index with arrow keys ---
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const onTabKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, current: Tab) => {
    const i = TAB_ORDER.indexOf(current);
    let next: Tab | null = null;
    if (e.key === 'ArrowRight') next = TAB_ORDER[(i + 1) % TAB_ORDER.length];
    else if (e.key === 'ArrowLeft') next = TAB_ORDER[(i - 1 + TAB_ORDER.length) % TAB_ORDER.length];
    else if (e.key === 'Home') next = TAB_ORDER[0];
    else if (e.key === 'End') next = TAB_ORDER[TAB_ORDER.length - 1];
    if (!next) return;
    e.preventDefault();
    dispatch({ type: 'setTab', tab: next });
    tabRefs.current[next]?.focus();
  };
  const tabDefs: { id: Tab; label: string }[] = [
    { id: 'goals', label: 'Goals' },
    { id: 'evidence', label: `Clues ${g.found.length}/${c.evidence.length}` },
    { id: 'notes', label: g.unread > 0 ? `Feed (${g.unread})` : 'Feed' },
  ];

  // --- Squad feed data ---
  const [squadDraft, setSquadDraft] = useState('');
  const feedRef = useRef<HTMLDivElement>(null);
  const noteCount = g.notes.length;
  useEffect(() => {
    if (g.tab !== 'notes') return;
    const el = feedRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [noteCount, g.tab]);

  const chatNotes = g.notes.filter((n) => !(n.seed && squad.inRoom)).slice(-60);
  const colorFor = (who: string) => {
    const idx = squad.members.findIndex((m) => m === who);
    if (idx >= 0) return SEAT_COLORS[idx % SEAT_COLORS.length];
    let h = 0;
    for (let k = 0; k < who.length; k++) h = (h + who.charCodeAt(k)) % SEAT_COLORS.length;
    return SEAT_COLORS[h];
  };
  const sendSquad = () => {
    const text = squadDraft.trim();
    if (!text) return;
    onSquadMessage(text);
    setSquadDraft('');
  };
  let feedHint = 'Solo game — notes here are just for you.';
  if (squad.inRoom) {
    feedHint =
      squad.members.length > 1
        ? `Squad chat · ${squad.label}`
        : `Just you in ${squad.label} so far — share the room code to invite friends.`;
  }

  return (
    <div className="game-body">
      {/* ---------------- Sidebar ---------------- */}
      <aside className="side">
        <div className="side-search">
          <div className="search-box">
            <Icon name="search" size={18} />
            <input
              ref={searchRef}
              type="search"
              placeholder="Search chats"
              aria-label="Search suspects or messages"
              aria-keyshortcuts="/"
              title="Press / to search"
              value={g.search}
              onChange={(e) => dispatch({ type: 'setSearch', text: e.target.value })}
            />
          </div>
        </div>

        <div className="side-list">
          {contacts.map((p) => (
            <button
              key={p.s.id}
              type="button"
              className={`side-row ${p.active ? 'side-row-on' : ''}`}
              onClick={() => onSelect(p.s.id)}
              aria-current={p.active ? 'true' : undefined}
            >
              <Avatar face={faceOf(p.s.id)} size={36} mood={moodOf(g, p.s)} ring={p.ring} />
              <span className="side-info">
                <span className="side-top">
                  <strong className="display side-name">{p.s.name}</strong>
                  <span className="muted side-time">{p.time}</span>
                </span>
                <span className="side-preview">{p.preview}</span>
                <span className="side-meter">
                  <span className="meter-track" aria-hidden="true">
                    <span
                      className="meter-fill"
                      style={{ width: `${p.composure}%`, background: p.st === 0 ? 'var(--ok)' : 'var(--accent-ink)' }}
                    />
                  </span>
                  <span className="display side-badge" style={{ color: p.badgeColor }}>
                    {p.badge}
                  </span>
                </span>
              </span>
            </button>
          ))}
          {contacts.length === 0 && <div className="side-empty muted">No suspect or message matches your search.</div>}
        </div>

        <div className="side-spacer" />

        <div className="side-foot">
          <div>
            <div className="display side-squad-title">Your squad</div>
            <div className="mono muted small">{squad.label}</div>
          </div>
          <div className="squad-dots" role="img" aria-label={`In this room: ${squad.members.join(', ')}`}>
            {squad.members.map((n, i) => (
              <span key={i} className="squad-dot display" style={{ background: SEAT_COLORS[i % SEAT_COLORS.length] }}>
                {n.charAt(0).toUpperCase()}
              </span>
            ))}
          </div>
        </div>

        <nav className="side-nav" aria-label="Game actions">
          <button
            type="button"
            className={`nav-btn ${g.screen === 'room' && !g.help && !g.picking ? 'nav-on' : ''}`}
            onClick={() => dispatch({ type: 'goto', screen: 'room' })}
          >
            <Icon name="chat" size={22} />
            <span className="display">Chats</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${g.tab === 'notes' ? 'nav-on' : ''}`}
            aria-label="Squad feed and chat"
            onClick={() => {
              dispatch({ type: 'goto', screen: 'room' });
              dispatch({ type: 'setTab', tab: 'notes' });
            }}
          >
            <Icon name="squad" size={22} />
            <span className="display">Feed</span>
            {g.unread > 0 && !(g.screen === 'room' && g.tab === 'notes') && (
              <span className="nav-badge display">{g.unread}</span>
            )}
          </button>
          <button
            type="button"
            className={`nav-btn ${g.screen === 'board' ? 'nav-on' : ''}`}
            onClick={() => dispatch({ type: 'goto', screen: 'board' })}
          >
            <Icon name="board" size={22} />
            <span className="display">Board</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${g.screen === 'room' && g.help ? 'nav-on' : ''}`}
            onClick={() => dispatch({ type: 'toggleHelp' })}
          >
            <Icon name="help" size={22} strokeWidth={2.6} />
            <span className="display">Help</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${g.screen === 'accuse' ? 'nav-on' : ''}`}
            onClick={() => dispatch({ type: 'goto', screen: 'accuse' })}
          >
            <Icon name="gavel" size={22} />
            <span className="display">Accuse</span>
          </button>
        </nav>
      </aside>

      {/* ---------------- Chat / main workspace ---------------- */}
      <main id="main" tabIndex={-1} className="chat">
        {g.help ? (
          <HelpPanel onClose={() => dispatch({ type: 'toggleHelp' })} />
        ) : g.picking ? (
          <div className="picker">
            <div className="picker-head">
              <div>
                <p className="eyebrow">SHOW EVIDENCE</p>
                <h2 className="display picker-title">Pick a clue to put in front of {cur.name}</h2>
              </div>
              <button type="button" className="btn btn-key btn-sm" onClick={() => dispatch({ type: 'closePicker' })}>
                <span className="display">Cancel</span>
              </button>
            </div>
            <p className="muted small picker-hint">
              {claim ? (
                <>
                  If it clashes with <strong>“{claim}”</strong>, their story cracks — and a correct proof costs nothing. A
                  wrong proof costs 1 energy.
                </>
              ) : (
                'Nothing left to prove on this suspect.'
              )}
            </p>
            <div className="picker-list">
              {usableList.map((ev) => (
                <button key={ev.id} type="button" className="evidence-option" onClick={() => onPresent(ev.id)}>
                  <span className="display evidence-option-title">{ev.title}</span>
                  <span className="muted small">{ev.detail}</span>
                  <span className="display show-tag">SHOW THIS →</span>
                </button>
              ))}
              {usableList.length === 0 && <p className="empty-note muted">{noUsableText}</p>}
            </div>
          </div>
        ) : (
          <>
            <div className="chat-head">
              <Avatar
                face={faceOf(cur.id)}
                size={40}
                mood={mood}
                ring={stage > 0 ? 'var(--accent-ink)' : 'var(--ok)'}
                label={`Portrait of ${cur.name}`}
              />
              <div className="chat-who">
                <strong className="display chat-name">{cur.name}</strong>
                <span className="muted small">{cur.role}</span>
              </div>
              <div className="composure" title="How close they are to cracking">
                <div className="composure-head">
                  <span className="display">Composure</span>
                  <strong className="display">{composure}%</strong>
                </div>
                <div className="composure-bar" aria-hidden="true">
                  {Array.from({ length: 10 }, (_, i) => (
                    <span key={i} style={{ background: i < Math.round(composure / 10) ? compColor : 'var(--line)' }} />
                  ))}
                </div>
              </div>
            </div>

            <div className="claim-bar">
              {claim ? (
                <>
                  <span className="eyebrow">{stage > 0 ? 'NEW CLAIM' : 'THEIR CLAIM'}</span>
                  <p className="claim-text">{claim}</p>
                </>
              ) : (
                <div className="claim-closed">
                  <strong className="display">STORY COLLAPSED</strong>
                  <span className="muted small">Nothing left to hide here.</span>
                </div>
              )}
            </div>

            <div className="chat-scroll" ref={scrollRef}>
              {messages.map((m, i) => (
                <MessageView key={i} m={m} />
              ))}

              {!g.coachDone && claim && (
                <div className="coach pop">
                  <Icon name="bulb" size={18} />
                  <span className="small">
                    Read their claim above. If a clue clashes with it, tap <strong>SHOW EVIDENCE</strong> and pick the
                    clue.
                  </span>
                  <button type="button" className="btn btn-key btn-sm" onClick={() => dispatch({ type: 'dismissCoach' })}>
                    <span className="display">Got it</span>
                  </button>
                </div>
              )}

              {available.length > 0 && g.left > 0 && (
                <div className="question-list">
                  <div className="eyebrow muted">SUGGESTED QUESTIONS</div>
                  {available.map((q) => (
                    <button key={q.id} type="button" className={`question-btn ${q.after ? 'question-new' : ''}`} onClick={() => onAsk(q)}>
                      <span>{q.text}</span>
                      {q.after && <span className="display q-new">NEW</span>}
                    </button>
                  ))}
                </div>
              )}
              {g.left > 0 && available.length === 0 && (
                <p className="muted small chat-note">No suggested questions left here. Show evidence or try another suspect.</p>
              )}
            </div>

            <div className="chat-actions">
              {g.left < 1 ? (
                <div className="out-of-energy">
                  <span className="small">Out of question energy — no more questions or evidence.</span>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => dispatch({ type: 'goto', screen: 'accuse' })}>
                    MAKE YOUR ACCUSATION
                  </button>
                </div>
              ) : (
                <>
                  <form
                    className="composer"
                    onSubmit={(e) => {
                      e.preventDefault();
                      dispatch({ type: 'sendDraft' });
                    }}
                  >
                    <input
                      className="input composer-input"
                      type="text"
                      placeholder="Type your own question (costs 1 energy, they will dodge)"
                      aria-label="Type your own question"
                      value={g.draft}
                      onChange={(e) => dispatch({ type: 'setDraft', text: e.target.value })}
                    />
                    <button type="submit" className="btn btn-key btn-icon" aria-label="Send question" disabled={!g.draft.trim()}>
                      <Icon name="send" size={20} />
                    </button>
                  </form>
                  <button
                    type="button"
                    className={`btn btn-gold evidence-btn ${!g.coachDone && claim ? 'pulse' : ''}`}
                    onClick={() => dispatch({ type: 'openPicker' })}
                  >
                    <Icon name="clue" size={18} />
                    <span className="display">SHOW EVIDENCE</span>
                    <span className="count-badge display">{usableEvidence.length}</span>
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </main>

      {/* ---------------- Notebook ---------------- */}
      <aside className="notes" aria-label="Case notebook">
        <div className="tabs" role="tablist" aria-label="Notebook sections">
          {tabDefs.map(({ id, label }) => (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[id] = el;
              }}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={g.tab === id}
              aria-controls={`tabpanel-${id}`}
              tabIndex={g.tab === id ? 0 : -1}
              className={`tab ${g.tab === id ? 'tab-on' : ''}`}
              onClick={() => dispatch({ type: 'setTab', tab: id })}
              onKeyDown={(e) => onTabKeyDown(e, id)}
            >
              {label}
            </button>
          ))}
        </div>

        {g.tab === 'goals' && (
          <div id="tabpanel-goals" role="tabpanel" aria-labelledby="tab-goals" className="notes-scroll">
            <div className="goals-progress">
              <div className="stat-line">
                <strong className="display">
                  {doneCount} of {goals.length} done
                </strong>
                <span className="muted small">{doneCount * 20}%</span>
              </div>
              <div className="xp-bar">
                <span className="xp-fill" style={{ width: `${doneCount * 20}%` }} />
              </div>
            </div>
            {goals.map((o, i) => (
              <div key={i} className={`goal ${o.locked ? 'goal-locked' : o.done ? 'goal-done' : ''}`}>
                <span className="goal-icon">
                  {o.locked ? <Icon name="lock" size={15} /> : o.done ? <Icon name="check" size={16} /> : <span className="goal-dot" />}
                </span>
                <span className="goal-body">
                  <span className={o.done && !o.locked ? 'goal-strike' : ''}>{o.locked ? 'Locked quest' : o.label}</span>
                  <span className="small" style={{ color: o.locked ? 'var(--muted)' : 'var(--gold)' }}>
                    {o.locked ? o.hint : o.reward}
                  </span>
                </span>
              </div>
            ))}
          </div>
        )}

        {g.tab === 'evidence' && (
          <div id="tabpanel-evidence" role="tabpanel" aria-labelledby="tab-evidence" className="notes-scroll">
            <p className="muted small notes-hint">
              {g.found.length} of {c.evidence.length} clues found. Tap SHOW to present a clue to {cur.name.split(' ')[0]}.
            </p>
            {foundList.map((e) => {
              const used = isEvidenceUsed(g, c, e.id);
              const canShow = !used && canProve;
              return (
                <div className="clue-item" key={e.id}>
                  <div className="clue-top">
                    <strong className="display">{e.title}</strong>
                    {used && <span className="mini-tag display">USED</span>}
                  </div>
                  <p className="small muted">{e.detail}</p>
                  {canShow && (
                    <button type="button" className="btn btn-gold btn-sm" onClick={() => onPresent(e.id)}>
                      <span className="display">SHOW TO {cur.name.split(' ')[0].toUpperCase()}</span>
                    </button>
                  )}
                </div>
              );
            })}
            {g.found.length < c.evidence.length && (
              <p className="muted small notes-hint">{c.evidence.length - g.found.length} clues are still out there.</p>
            )}
          </div>
        )}

        {g.tab === 'notes' && (
          <div id="tabpanel-notes" role="tabpanel" aria-labelledby="tab-notes" className="notes-panel">
            <div className="squad-chat" ref={feedRef} aria-live="polite">
              <p className="squad-chat-hint muted small">{feedHint}</p>
              {chatNotes.length === 0 && (
                <p className="muted small notes-hint">
                  No messages yet.{' '}
                  {squad.inRoom
                    ? squad.members.length > 1
                      ? 'Say hi to your squad.'
                      : 'Share the room code so your squad can join.'
                    : ''}
                </p>
              )}
              {chatNotes.map((n, i) => {
                const isSystem = !n.mine && n.who === 'System';
                if (isSystem) {
                  return (
                    <div key={i} className="squad-sys">
                      {n.text}
                    </div>
                  );
                }
                if (n.mine) {
                  return (
                    <div key={i} className="squad-row squad-row-mine">
                      <div className="squad-bubble squad-bubble-mine">{n.text}</div>
                      <div className="squad-meta">You {n.time ?? ''}</div>
                    </div>
                  );
                }
                return (
                  <div key={i} className="squad-row">
                    <span
                      className="squad-avatar display"
                      style={{ background: colorFor(n.who) }}
                      aria-hidden="true"
                    >
                      {n.who.charAt(0).toUpperCase()}
                    </span>
                    <div className="squad-col">
                      <div className="squad-meta">
                        <strong className="display">{n.who}</strong> {n.time ?? ''}
                      </div>
                      <div className="squad-bubble">{n.text}</div>
                    </div>
                  </div>
                );
              })}
            </div>
            <form
              className="squad-composer"
              onSubmit={(e) => {
                e.preventDefault();
                sendSquad();
              }}
            >
              <input
                type="text"
                className="input squad-input"
                aria-label="Message your squad"
                placeholder="Message your squad"
                maxLength={200}
                value={squadDraft}
                onChange={(e) => setSquadDraft(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-key btn-icon"
                aria-label="Send message to squad"
                disabled={!squadDraft.trim()}
              >
                <Icon name="send" size={18} />
              </button>
            </form>
          </div>
        )}
      </aside>
    </div>
  );
}

function MessageView({ m }: { m: ChatMsg }) {
  if (m.type === 'sys') {
    if (m.kind === 'lie') {
      return (
        <div className="sys-lie" role="status">
          <span className="stamp display">LIE CAUGHT</span>
        </div>
      );
    }
    if (m.kind === 'loot') {
      return (
        <div className="sys-loot pop" role="status">
          <div className="sys-loot-head">
            <span className="display loot-tag">CLUE UNLOCKED</span>
            <Icon name="clue" size={16} />
          </div>
          <strong className="display">{m.text}</strong>
          <span className="muted small">{m.detail}</span>
        </div>
      );
    }
    return (
      <div className="sys-twist pop" role="status">
        <span className="display twist-tag">PLOT TWIST</span>
        <strong className="display">{m.text}</strong>
        <span className="small">{m.detail}</span>
      </div>
    );
  }
  const mine = m.type === 'q';
  const shown = m.who === 'You showed';
  return (
    <div className={`bubble-row ${mine ? 'bubble-row-mine' : ''}`}>
      <div className={`bubble ${mine ? 'bubble-q' : 'bubble-a'}`}>
        <span className="bubble-who display">{m.who}</span>
        <span>{m.text}</span>
        <span className="bubble-time mono">{shown ? `You showed evidence · ${m.time ?? ''}` : (m.time ?? '')}</span>
      </div>
    </div>
  );
}

function HelpPanel({ onClose }: { onClose: () => void }) {
  return (
    <div className="help-panel">
      <div className="help-head">
        <h2 className="display help-title">How to crack the case</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close help">
          <Icon name="close" />
        </button>
      </div>
      <ol className="help-list">
        <li>
          <strong>Ask suspects questions.</strong> Each detective gets {ENERGY} energy. Each question costs 1.
        </li>
        <li>
          <strong>Read the claim</strong> at the top of each chat. If a clue clashes with it, tap the gold{' '}
          <em>SHOW EVIDENCE</em> button. A correct proof is free.
        </li>
        <li>
          <strong>Catch enough lies</strong> and the story twists. New suspects, clues and questions open up.
        </li>
        <li>
          <strong>Accuse</strong> when you are ready: name the culprit and the one piece of evidence that proves it.
          Three stars = right culprit + right proof + every lie caught.
        </li>
      </ol>
      <button type="button" className="btn btn-primary" onClick={onClose}>
        BACK TO THE CHAT
      </button>
    </div>
  );
}
