import { describe, expect, it } from 'vitest';
import { CASES, getCase } from './cases';
import {
  ENERGY,
  createGame,
  evaluateVerdict,
  gameReducer,
  isEvidenceUsed,
  isQuestionReady,
  liveScore,
  nextHint,
  stageOf,
  visibleSuspects,
  type Action,
  type GameState,
} from './engine';

const run = (g: GameState, ...actions: Action[]): GameState => actions.reduce(gameReducer, g);

const WEDDING = getCase('wedding');

function select(suspectId: string): Action {
  return { type: 'selectSuspect', id: suspectId };
}

function findQ(caseId: string, qId: string) {
  const q = getCase(caseId)
    .suspects.flatMap((s) => s.qs)
    .find((x) => x.id === qId);
  if (!q) throw new Error(`question ${qId} not found`);
  return q;
}

function startGame(caseId: string): GameState {
  return run(createGame(caseId), { type: 'goto', screen: 'brief' }, { type: 'startCase' });
}

/**
 * Greedy detective: crack any lie whose evidence is already in hand (free),
 * otherwise spend energy on the question that unlocks an evidence needed to
 * crack an open claim. Returns the final state and the moves for debugging.
 */
function autoplay(caseId: string): { g: GameState; questions: number } {
  const c = getCase(caseId);
  let g = startGame(caseId);
  let questions = 0;
  for (let step = 0; step < 200; step++) {
    const vis = visibleSuspects(g, c);

    const crack = vis
      .map((s) => ({ s, lie: s.lies[stageOf(g, s)] }))
      .find(
        ({ lie }) =>
          !!lie &&
          g.found.includes(lie.breaks) &&
          !isEvidenceUsed(g, c, lie.breaks),
      ) ?? null;
    if (crack) {
      g = run(g, select(crack.s.id), { type: 'present', evidenceId: crack.lie!.breaks });
      continue;
    }

    const options = vis.flatMap((s) =>
      s.qs.filter((q) => !g.asked.includes(q.id) && isQuestionReady(g, s, q)).map((q) => ({ s, q })),
    );
    if (options.length === 0 || g.left < 1) break;

    const needed = new Set(
      vis.map((s) => s.lies[stageOf(g, s)]?.breaks).filter((x): x is string => !!x),
    );
    const best =
      options.find((o) => o.q.unlock && needed.has(o.q.unlock)) ??
      options.find((o) => o.q.unlock) ??
      options[0];
    g = run(g, select(best.s.id), { type: 'ask', q: best.q });
    questions += 1;
  }
  return { g, questions };
}

describe('CaseRoom engine', () => {
  it('starts with the default state', () => {
    const g = createGame('wedding');
    expect(g.screen).toBe('lobby');
    expect(g.left).toBe(ENERGY);
    expect(g.found).toEqual(['chat', 'blackshoes', 'petals']);
    expect(g.twisted).toBe(false);
    expect(g.caught).toEqual([]);
    expect(g.asked).toEqual([]);
    expect(visibleSuspects(g, WEDDING).map((s) => s.id)).toEqual(['pinky', 'gupta', 'bunty']);
  });

  it('asking a question costs 1 energy, unlocks its clue and cannot be repeated', () => {
    let g = startGame('wedding');
    const p2 = findQ('wedding', 'p2');
    g = run(g, select('pinky'), { type: 'ask', q: p2 });
    expect(g.left).toBe(ENERGY - 1);
    expect(g.found).toContain('golgappa');
    expect(g.asked).toContain('p2');
    const again = run(g, { type: 'ask', q: p2 });
    expect(again).toBe(g);
  });

  it('a custom question costs 1 energy and gets a dodge reply', () => {
    let g = startGame('wedding');
    g = run(g, select('pinky'), { type: 'setDraft', text: 'Where are the shoes?' }, { type: 'sendDraft' });
    expect(g.left).toBe(ENERGY - 1);
    expect(g.draft).toBe('');
    expect(g.extra.pinky.some((m) => m.type === 'a' && m.text.includes('lawyer'))).toBe(true);
  });

  it('wrong evidence costs 1 energy, right evidence is free and cracks the lie', () => {
    let g = startGame('wedding');
    g = run(g, select('pinky'), { type: 'present', evidenceId: 'petals' });
    expect(g.left).toBe(ENERGY - 1);
    expect(g.caught).toEqual([]);
    expect(g.extra.pinky.some((m) => m.type === 'a' && m.text === WEDDING.suspects[0].nope)).toBe(true);

    const before = g.left;
    g = run(g, { type: 'present', evidenceId: 'chat' });
    expect(g.left).toBe(before);
    expect(g.caught).toEqual(['pinky#0']);
    expect(isEvidenceUsed(g, WEDDING, 'chat')).toBe(true);
    expect(g.extra.pinky.some((m) => m.type === 'sys' && m.kind === 'lie')).toBe(true);

    // Used evidence cannot be shown again.
    const repeat = run(g, { type: 'present', evidenceId: 'chat' });
    expect(repeat).toEqual(g);
  });

  it('the second caught lie triggers the plot twist and opens a hidden suspect', () => {
    let g = startGame('wedding');
    g = run(g, select('pinky'), { type: 'ask', q: findQ('wedding', 'p2') }, { type: 'present', evidenceId: 'chat' });
    expect(g.twisted).toBe(false);
    expect(visibleSuspects(g, WEDDING).map((s) => s.id)).not.toContain('sonu');

    g = run(g, select('bunty'), { type: 'present', evidenceId: 'golgappa' });
    expect(g.twisted).toBe(true);
    expect(g.popup).toBe(true);
    expect(g.found).toContain('note');
    expect(visibleSuspects(g, WEDDING).map((s) => s.id)).toContain('sonu');
    expect(g.left).toBe(ENERGY - 1);

    const closed = run(g, { type: 'closePopup' });
    expect(closed.popup).toBe(false);
  });

  it('after-questions stay locked until their gate opens', () => {
    let g = startGame('wedding');
    const p4 = findQ('wedding', 'p4'); // after: 'crack'
    g = run(g, select('pinky'), { type: 'ask', q: p4 });
    expect(g.asked).not.toContain('p4');
    expect(isQuestionReady(g, WEDDING.suspects[0], p4)).toBe(false);

    g = run(g, { type: 'present', evidenceId: 'chat' });
    expect(isQuestionReady(g, WEDDING.suspects[0], p4)).toBe(true);
    g = run(g, { type: 'ask', q: p4 });
    expect(g.asked).toContain('p4');
  });

  it('squad feed unread counts only messages that arrive off the Feed tab', () => {
    let g = startGame('wedding');
    g = run(g, { type: 'setTab', tab: 'goals' });

    g = run(g, { type: 'addNote', note: { who: 'Riya', text: 'Over here!', time: '10:00' } });
    expect(g.unread).toBe(1);
    expect(g.notes[g.notes.length - 1]?.text).toBe('Over here!');

    g = run(g, { type: 'setTab', tab: 'notes' });
    expect(g.unread).toBe(0);

    // Arriving while the Feed is open is already read.
    g = run(g, { type: 'addNote', note: { who: 'Aman', text: 'Checking the clues.', time: '10:01' } });
    expect(g.unread).toBe(0);

    // Own messages never count as unread, even from another tab.
    g = run(
      g,
      { type: 'setTab', tab: 'goals' },
      { type: 'addNote', note: { who: 'You', text: 'On it.', time: '10:02', mine: true } },
    );
    expect(g.unread).toBe(0);
  });

  it('locking an incomplete accusation only sets the warning flag', () => {
    let g = startGame('wedding');
    g = run(g, { type: 'lockAccusation' });
    expect(g.screen).toBe('room');
    expect(g.tried).toBe(true);

    g = run(g, { type: 'chooseAccused', id: 'gupta' }, { type: 'chooseProof', id: 'valet' });
    expect(g.tried).toBe(false);
    g = run(g, { type: 'lockAccusation' });
    expect(g.screen).toBe('verdict');
    expect(evaluateVerdict(g, WEDDING)?.stars).toBe(2);
  });

  it('verdict scoring: wrong person, right person/weak proof, full solve', () => {
    const base = startGame('wedding');

    const wrong = run(base, { type: 'chooseAccused', id: 'pinky' }, { type: 'chooseProof', id: 'chat' }, { type: 'lockAccusation' });
    const vWrong = evaluateVerdict(wrong, WEDDING)!;
    expect(vWrong.outcome).toBe('wrong-person');
    expect(vWrong.stars).toBe(0);
    expect(vWrong.totalXp).toBe(0);
    expect(vWrong.badges.every((b) => !b.on)).toBe(true);

    const weak = run(base, { type: 'chooseAccused', id: 'gupta' }, { type: 'chooseProof', id: 'blackshoes' }, { type: 'lockAccusation' });
    const vWeak = evaluateVerdict(weak, WEDDING)!;
    expect(vWeak.outcome).toBe('right-person');
    expect(vWeak.stars).toBe(1);
    expect(vWeak.totalXp).toBe(300 + ENERGY * 10);

    const incomplete = run(base, { type: 'chooseAccused', id: 'gupta' }, { type: 'chooseProof', id: 'valet' }, { type: 'lockAccusation' });
    const vIncomplete = evaluateVerdict(incomplete, WEDDING)!;
    expect(vIncomplete.correct).toBe(true);
    expect(vIncomplete.stars).toBe(2);
    expect(vIncomplete.totalXp).toBe(300 + 200 + ENERGY * 10);

    expect(evaluateVerdict(base, WEDDING)).toBeNull();
  });

  it('detective instinct suggests a free evidence move before spending energy', () => {
    let g = startGame('wedding');
    const first = nextHint(g, WEDDING);
    expect(first.kind).toBe('evidence');
    if (first.kind === 'evidence') {
      expect(first.suspectId).toBe('pinky');
      expect(first.evidenceId).toBe('chat');
    }

    // After cracking Pinky, chat is used up and no found clue breaks the open claims yet.
    g = run(g, select('pinky'), { type: 'present', evidenceId: 'chat' });
    const next = nextHint(g, WEDDING);
    expect(next.kind).toBe('question');
    if (next.kind === 'question') {
      expect(next.text.length).toBeGreaterThan(0);
    }
  });

  for (const c of CASES) {
    it(`case "${c.title}" is fully solvable to 3 stars`, () => {
      const { g, questions } = autoplay(c.id);
      const allLies = c.suspects.reduce((n, s) => n + s.lies.length, 0);
      expect(g.caught.length).toBe(allLies);
      expect(g.twisted).toBe(true);
      expect(g.left).toBeGreaterThan(0);
      expect(questions).toBeLessThanOrEqual(ENERGY);

      const final = run(
        g,
        { type: 'chooseAccused', id: c.culprit },
        { type: 'chooseProof', id: c.key },
        { type: 'lockAccusation' },
      );
      const v = evaluateVerdict(final, c)!;
      expect(v.correct).toBe(true);
      expect(v.stars).toBe(3);
      expect(v.solvedAll).toBe(g.found.length === c.evidence.length && g.caught.length === allLies);
      expect(liveScore(g, c).xpPct).toBe(100);
    });
  }
});
