/** Core data model for a case file. Everything is plain data — no assets. */

export type FaceStyle = 'short' | 'long' | 'bun' | 'sides' | 'spiky' | 'cap';

export interface Face {
  bg: string;
  shirt: string;
  skin: string;
  hairStyle: FaceStyle;
  hairColor: string;
  stache: boolean;
  glasses: boolean;
}

export interface Evidence {
  id: string;
  title: string;
  detail: string;
  /** True when the clue is already on the board when the case opens. */
  start?: boolean;
}

export interface Lie {
  /** What the suspect claims. Shown at the top of their chat. */
  claim: string;
  /** Evidence id that breaks this claim. */
  breaks: string;
  /** What they admit once caught. */
  crack: string;
  /** Optional evidence id awarded when this lie cracks. */
  give?: string;
}

export interface Question {
  id: string;
  text: string;
  a: string;
  /** Evidence id unlocked by this answer. */
  unlock?: string;
  /** Show only after a lie is cracked, after the twist, or after both. */
  after?: 'crack' | 'twist' | 'both';
}

export interface Suspect {
  id: string;
  name: string;
  role: string;
  blurb: string;
  /** Hidden until the plot twist reveals them. */
  hidden?: boolean;
  /** First message in the chat. */
  open: string;
  lies: Lie[];
  /** The final, true claim once every lie is cracked. */
  truth?: string;
  /** Reply to typed questions that are not on the list. */
  dodge: string;
  /** Reply when the wrong evidence is shown. */
  nope: string;
  qs: Question[];
}

export interface TimelineBeat {
  time: string;
  text: string;
}

export interface CaseFile {
  id: string;
  file: string;
  title: string;
  mood: string;
  hook: string;
  intro: string;
  timeline: TimelineBeat[];
  /** The question the player must answer. */
  question: string;
  culprit: string;
  /** The evidence that proves it. */
  key: string;
  /** Evidence that points at the culprit without proving it. */
  weak: string;
  weakText: string;
  win: string;
  lose: string;
  reveal: string[];
  secrets: { who: string; text: string }[];
  notes: { who: string; text: string }[];
  twist: {
    /** Number of lies that must be cracked to trigger the twist. */
    after: number;
    title: string;
    give: string[];
    text: string;
  };
  suspects: Suspect[];
  evidence: Evidence[];
}
