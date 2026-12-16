export type IconName =
  | 'search'
  | 'chat'
  | 'squad'
  | 'board'
  | 'help'
  | 'gavel'
  | 'soundOn'
  | 'soundOff'
  | 'sun'
  | 'moon'
  | 'arrowLeft'
  | 'send'
  | 'copy'
  | 'check'
  | 'lock'
  | 'close'
  | 'clock'
  | 'plus'
  | 'bolt'
  | 'userPlus'
  | 'clue'
  | 'bulb'
  | 'shield'
  | 'star';

const PATHS: Record<IconName, string[]> = {
  search: ['M4 10.5a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M15.5 15.5L21 21'],
  chat: ['M4 5h16v11H9l-5 4z'],
  squad: ['M3 4h13v9H8l-5 4zM19 9h2v11l-4-3h-6v-1'],
  board: ['M4 4h6v6H4zM14 14h6v6h-6zM10 10l4 4M15 4h5v5h-5zM4 15h5v5H4z'],
  help: ['M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18.5v.1'],
  gavel: ['M13 3l8 8M10.5 5.5l8 8M15.5 8.5L6 18M3 21h10'],
  soundOn: ['M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12'],
  soundOff: ['M4 9h4l5-4v14l-5-4H4zM16 9.5l5 5M21 9.5l-5 5'],
  sun: ['M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19'],
  moon: ['M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z'],
  arrowLeft: ['M19 12H5M11 6l-6 6 6 6'],
  send: ['M12 19V5M6 11l6-6 6 6'],
  copy: ['M9 9h11v11H9zM5 15H4V4h11v1'],
  check: ['M5 12l5 5L20 7'],
  lock: ['M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3'],
  close: ['M6 6l12 12M18 6L6 18'],
  clock: ['M4 13a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 9v4l3 2M9 2h6'],
  plus: ['M12 5v14M5 12h14'],
  bolt: ['M13 2L4 14h6l-1 8 9-12h-6z'],
  userPlus: ['M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6'],
  clue: ['M5 4h10l4 4v12H5zM14 4v5h5M8 13h8M8 17h5'],
  bulb: ['M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.5 1 2.5h6c0-1 .4-1.9 1-2.5A6 6 0 0 0 12 3z'],
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'],
  star: ['M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z'],
};

export function Icon({
  name,
  size = 22,
  strokeWidth = 2.2,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

/** Filled star for the verdict screen. */
export function Star({ size, fill, delay = 0 }: { size: number; fill: boolean; delay?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="star"
      style={{ animationDelay: `${delay}s` }}
    >
      <path
        d="M32 6l7.6 16.1 17.6 2.3-12.9 12 3.3 17.3L32 45.2 16.4 53.7l3.3-17.3-12.9-12 17.6-2.3z"
        fill={fill ? 'var(--gold-fill)' : 'transparent'}
        stroke={fill ? 'var(--gold-fill)' : 'var(--border)'}
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
