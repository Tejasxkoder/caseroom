import type { CaseFile, Evidence, Question, Suspect } from './types';
import { getCase } from './cases';

export const ENERGY = 20;
export const CASE_TIME_SECONDS = 35 * 60;

export type Screen = 'lobby' | 'party' | 'brief' | 'room' | 'board' | 'accuse' | 'verdict';
export type Tab = 'goals' | 'evidence' | 'notes';

export type ChatMsg =
  | { type: 'q' | 'a'; who: string; text: string; time?: string }
  | { type: 'sys'; kind: 'lie' | 'loot' | 'twist'; text: string; detail?: string };

export interface Note {
  who: string;
  text: string;
  time?: string;
  mine?: boolean;
  /** Sample case notes — not shown inside a room with real players. */
  seed?: boolean;
}

export interface GameState {
  screen: Screen;
  caseId: string;
  active: string;
  asked: string[];
  extra: Record<string, ChatMsg[]>;
  found: string[];
  caught: string[];
  twisted: boolean;
  popup: boolean;
  left: number;
  picking: boolean;
  draft: string;
  search: string;
  tab: Tab;
  help: boolean;
  focus: string;
  accused: string | null;
  proof: string | null;
  tried: boolean;
  notes: Note[];
  unread: number;
  coachDone: boolean;
  started: boolean;
  startedAt: number | null;
}

export type Action =
  | { type: 'goto'; screen: Screen }
  | { type: 'pickCase'; caseId: string }
  | { type: 'startCase' }
  | { type: 'selectSuspect'; id: string }
  | { type: 'ask'; q: Question }
  | { type: 'setDraft'; text: string }
  | { type: 'sendDraft' }
  | { type: 'setSearch'; text: string }
  | { type: 'setTab'; tab: Tab }
  | { type: 'toggleHelp' }
  | { type: 'openPicker' }
  | { type: 'closePicker' }
  | { type: 'present'; evidenceId: string }
  | { type: 'setFocus'; id: string }
  | { type: 'chooseAccused'; id: string }
  | { type: 'chooseProof'; id: string }
  | { type: 'lockAccusation' }
  | { type: 'closePopup' }
  | { type: 'dismissCoach' }
  | { type: 'addNote'; note: Note }
  | { type: 'setUnread'; n: number }
  | { type: 'restart' };

export function stamp(d: Date = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ */
/* Derived state — pure selectors                                      */
/* ------------------------------------------------------------------ */

export function visibleSuspects(g: GameState, c: CaseFile): Suspect[] {
  return c.suspects.filter((s) => !s.hidden || g.twisted);
}

export function stageOf(g: GameState, s: Suspect): number {
  return s.lies.filter((_, i) => g.caught.includes(`${s.id}#${i}`)).length;
}

export function claimOf(g: GameState, s: Suspect): string {
  const lie = s.lies[stageOf(g, s)];
  return lie ? lie.claim : (s.truth ?? '');
}

export function askedCount(g: GameState, s: Suspect): number {
  return s.qs.filter((q) => g.asked.includes(q.id)).length;
}

export function composureOf(g: GameState, s: Suspect): number {
  const stage = stageOf(g, s);
  return Math.max(10, 100 - 5 * askedCount(g, s) - (stage > 0 ? 45 : 0) - (stage > 1 ? 30 : 0));
}

export type Mood = 'calm' | 'nervous' | 'cornered';

/** Drives the avatar's expression — the visual "tell". */
export function moodOf(g: GameState, s: Suspect): Mood {
  const stage = stageOf(g, s);
  if (stage === 0) return 'calm';
  return stage >= s.lies.length ? 'cornered' : 'nervous';
}

export function isQuestionReady(g: GameState, s: Suspect, q: Question): boolean {
  if (!q.after) return true;
  const cracked = stageOf(g, s) > 0;
  if (q.after === 'twist') return g.twisted;
  if (q.after === 'crack') return cracked;
  return cracked && g.twisted;
}

export function isEvidenceUsed(g: GameState, c: CaseFile, evId: string): boolean {
  return c.suspects.some((s) =>
    s.lies.some((lie, i) => lie.breaks === evId && g.caught.includes(`${s.id}#${i}`)),
  );
}

export function foundEvidence(g: GameState, c: CaseFile): Evidence[] {
  return c.evidence.filter((e) => g.found.includes(e.id));
}

/** Evidence that would break the *current* open claim of a suspect. */
export function breaksFor(g: GameState, c: CaseFile, suspect: Suspect): Evidence | null {
  const lie = suspect.lies[stageOf(g, suspect)];
  if (!lie || !g.found.includes(lie.breaks)) return null;
  return c.evidence.find((e) => e.id === lie.breaks) ?? null;
}

export function evidenceById(c: CaseFile, id: string): Evidence | undefined {
  return c.evidence.find((e) => e.id === id);
}

export function suspectById(c: CaseFile, id: string): Suspect | undefined {
  return c.suspects.find((s) => s.id === id);
}

/* ------------------------------------------------------------------ */
/* Reducer                                                             */
/* ------------------------------------------------------------------ */

export function createGame(caseId: string): GameState {
  const c = getCase(caseId);
  const extra: Record<string, ChatMsg[]> = {};
  c.suspects.forEach((s) => {
    extra[s.id] = [];
  });
  const startFound = c.evidence.filter((e) => e.start).map((e) => e.id);
  return {
    screen: 'lobby',
    caseId: c.id,
    active: c.suspects[0].id,
    asked: [],
    extra,
    found: startFound,
    caught: [],
    twisted: false,
    popup: false,
    left: ENERGY,
    picking: false,
    draft: '',
    search: '',
    tab: 'goals',
    help: false,
    focus: startFound[0] ?? '',
    accused: null,
    proof: null,
    tried: false,
    notes: c.notes.map((n) => ({ ...n, seed: true })),
    unread: 0,
    coachDone: false,
    started: false,
    startedAt: null,
  };
}

function withMessages(g: GameState, suspectId: string, list: ChatMsg[]): Record<string, ChatMsg[]> {
  const t = stamp();
  const stamped = list.map((m) => (m.type === 'sys' ? m : { ...m, time: t }));
  return { ...g.extra, [suspectId]: [...(g.extra[suspectId] ?? []), ...stamped] };
}

function resetChatFields(): Pick<GameState, 'picking' | 'help' | 'popup'> {
  return { picking: false, help: false, popup: false };
}

export function gameReducer(g: GameState, action: Action): GameState {
  switch (action.type) {
    case 'goto': {
      const unread = action.screen === 'room' && g.tab === 'notes' ? 0 : g.unread;
      return { ...g, ...resetChatFields(), screen: action.screen, unread };
    }

    case 'pickCase':
      return createGame(action.caseId);

    case 'startCase': {
      if (g.screen !== 'brief' && g.screen !== 'party') return g;
      return {
        ...g,
        ...resetChatFields(),
        screen: 'room',
        started: true,
        startedAt: g.startedAt ?? Date.now(),
      };
    }

    case 'selectSuspect':
      return { ...g, active: action.id, screen: 'room', ...resetChatFields(), draft: '', search: g.search };

    case 'ask': {
      const c = getCase(g.caseId);
      const s = suspectById(c, g.active);
      if (!s || g.left < 1 || g.asked.includes(action.q.id)) return g;
      if (!isQuestionReady(g, s, action.q)) return g;
      const list: ChatMsg[] = [
        { type: 'q', who: 'You', text: action.q.text },
        { type: 'a', who: s.name, text: action.q.a },
      ];
      let found = g.found;
      let notes = g.notes;
      if (action.q.unlock && !found.includes(action.q.unlock)) {
        const ev = evidenceById(c, action.q.unlock);
        if (ev) {
          found = [...found, ev.id];
          list.push({ type: 'sys', kind: 'loot', text: ev.title, detail: ev.detail });
          notes = [...notes, { who: 'System', text: `Found: ${ev.title}`, time: stamp() }];
        }
      }
      return {
        ...g,
        extra: withMessages(g, s.id, list),
        found,
        notes,
        asked: [...g.asked, action.q.id],
        left: g.left - 1,
        picking: false,
      };
    }

    case 'setDraft':
      return { ...g, draft: action.text };

    case 'sendDraft': {
      const c = getCase(g.caseId);
      const text = g.draft.trim();
      if (!text || g.left < 1) return g;
      const s = suspectById(c, g.active);
      if (!s) return g;
      return {
        ...g,
        extra: withMessages(g, s.id, [
          { type: 'q', who: 'You', text },
          { type: 'a', who: s.name, text: s.dodge },
        ]),
        left: g.left - 1,
        draft: '',
        help: false,
        picking: false,
      };
    }

    case 'setSearch':
      return { ...g, search: action.text };

    case 'setTab': {
      const unread = action.tab === 'notes' ? 0 : g.unread;
      return { ...g, tab: action.tab, unread };
    }

    case 'toggleHelp':
      return {
        ...g,
        screen: 'room',
        help: g.screen === 'room' ? !g.help : true,
        picking: false,
      };

    case 'openPicker':
      return { ...g, screen: 'room', picking: true, help: false, coachDone: true };

    case 'closePicker':
      return { ...g, picking: false };

    case 'present': {
      const c = getCase(g.caseId);
      const s = suspectById(c, g.active);
      if (!s) return g;
      const ev = evidenceById(c, action.evidenceId);
      if (!ev || !g.found.includes(ev.id)) return { ...g, picking: false };
      const stage = stageOf(g, s);
      const lie = s.lies[stage];
      if (g.left < 1 || isEvidenceUsed(g, c, ev.id) || (!lie && !s.truth)) {
        return { ...g, picking: false };
      }
      const shown: ChatMsg = { type: 'q', who: 'You showed', text: ev.title };

      if (lie && lie.breaks === ev.id) {
        const list: ChatMsg[] = [
          shown,
          { type: 'sys', kind: 'lie', text: 'Lie caught' },
          { type: 'a', who: s.name, text: lie.crack },
        ];
        const caught = [...g.caught, `${s.id}#${stage}`];
        let found = g.found;
        let notes = [...g.notes, { who: 'System', text: `Caught a lie: ${s.name}`, time: stamp() }];
        const reward = (id: string) => {
          if (found.includes(id)) return;
          const item = evidenceById(c, id);
          if (!item) return;
          found = [...found, id];
          list.push({ type: 'sys', kind: 'loot', text: item.title, detail: item.detail });
          notes = [...notes, { who: 'System', text: `Found: ${item.title}`, time: stamp() }];
        };
        if (lie.give) reward(lie.give);
        const twistNow = !g.twisted && caught.length >= c.twist.after;
        if (twistNow) {
          list.push({ type: 'sys', kind: 'twist', text: c.twist.title, detail: c.twist.text });
          c.twist.give.forEach(reward);
          notes = [...notes, { who: 'System', text: `Plot twist: ${c.twist.title}`, time: stamp() }];
        }
        return {
          ...g,
          extra: withMessages(g, s.id, list),
          caught,
          found,
          notes,
          twisted: g.twisted || twistNow,
          ...resetChatFields(),
          popup: twistNow,
          screen: 'room',
        };
      }

      return {
        ...g,
        extra: withMessages(g, s.id, [shown, { type: 'a', who: s.name, text: s.nope }]),
        left: g.left - 1,
        ...resetChatFields(),
        screen: 'room',
      };
    }

    case 'setFocus':
      return { ...g, focus: action.id };

    case 'chooseAccused':
      return { ...g, accused: action.id, tried: false };

    case 'chooseProof':
      return { ...g, proof: action.id, focus: action.id, tried: false };

    case 'lockAccusation': {
      if (!g.accused || !g.proof) return { ...g, tried: true };
      return { ...g, screen: 'verdict', popup: false, picking: false, help: false };
    }

    case 'closePopup':
      return { ...g, popup: false };

    case 'dismissCoach':
      return { ...g, coachDone: true };

    case 'addNote':
      return {
        ...g,
        notes: [...g.notes, action.note],
        unread: action.note.mine ? g.unread : g.unread + 1,
      };

    case 'setUnread':
      return { ...g, unread: action.n };

    case 'restart':
      return createGame(g.caseId);

    default:
      return g;
  }
}

/** Seconds left on the case clock (display only, like the prototype). */
export function timeLeftSeconds(g: GameState, now: number): number {
  if (g.startedAt == null) return CASE_TIME_SECONDS;
  return Math.max(0, CASE_TIME_SECONDS - Math.floor((now - g.startedAt) / 1000));
}

export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
