import { GLASSES_PATH, HAIR_PATHS, STACHE_PATH } from '../game/faces';
import type { Mood } from '../game/engine';
import type { Face } from '../game/types';

const INK = '#221F1A';
const SWEAT = '#8FC1F0';

/**
 * Code-drawn suspect portrait.
 * `mood` changes the expression as their story cracks — the visual "tell".
 */
export function Avatar({
  face,
  size = 40,
  mood = 'calm',
  ring,
  label,
  className = '',
}: {
  face: Face;
  size?: number;
  mood?: Mood;
  /** CSS color for the ring around the portrait. Omit for no ring. */
  ring?: string;
  label?: string;
  className?: string;
}) {
  const pad = ring ? 8 : 0;
  return (
    <span
      className={`avatar ${className}`}
      style={{
        width: size + pad,
        height: size + pad,
        padding: ring ? 2 : 0,
        border: ring ? `2px solid ${ring}` : undefined,
      }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg viewBox="0 0 64 64" width={size} height={size} style={{ display: 'block', borderRadius: '50%' }}>
        <rect width="64" height="64" fill={face.bg} />
        <path d="M8 64c2-14 12-20 24-20s22 6 24 20z" fill={face.shirt} />
        <circle cx="32" cy="29" r="14" fill={face.skin} />
        <path d={HAIR_PATHS[face.hairStyle]} fill={face.hairColor} />
        {face.stache && <path d={STACHE_PATH} fill={face.hairColor} />}
        {face.glasses && <path d={GLASSES_PATH} stroke={INK} strokeWidth="1.5" fill="none" />}

        {mood === 'calm' && (
          <>
            <path d="M26 28h.1M38 28h.1" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            <path d="M28 39.5q4 2.5 8 0" stroke={INK} strokeWidth="1.6" fill="none" strokeLinecap="round" />
          </>
        )}

        {mood === 'nervous' && (
          <>
            <path d="M22.5 24l4.5 1.6M41.5 24l-4.5 1.6" stroke={INK} strokeWidth="1.4" strokeLinecap="round" fill="none" />
            <circle cx="26" cy="28.2" r="2.9" fill="#fff" stroke={INK} strokeWidth="1.1" />
            <circle cx="38" cy="28.2" r="2.9" fill="#fff" stroke={INK} strokeWidth="1.1" />
            <circle cx="26.4" cy="28.6" r="1" fill={INK} />
            <circle cx="38.4" cy="28.6" r="1" fill={INK} />
            <path
              d="M27.5 40.2c2-1.8 3.5 1.8 5.5 0s3.5 1.8 4 0"
              stroke={INK}
              strokeWidth="1.6"
              fill="none"
              strokeLinecap="round"
            />
            <path d="M48 18.5c1.8 2.7 2.8 4.2 2.8 5.6a2.8 2.8 0 0 1-5.6 0c0-1.4 1-2.9 2.8-5.6z" fill={SWEAT} stroke={INK} strokeWidth="0.9" />
          </>
        )}

        {mood === 'cornered' && (
          <>
            <path d="M22.5 26.8q3.5 2.8 7 0M34.5 26.8q3.5 2.8 7 0" stroke={INK} strokeWidth="1.7" fill="none" strokeLinecap="round" />
            <ellipse cx="32" cy="40.2" rx="2.6" ry="2.2" fill={INK} />
            <path d="M48 17c1.8 2.7 2.8 4.2 2.8 5.6a2.8 2.8 0 0 1-5.6 0c0-1.4 1-2.9 2.8-5.6z" fill={SWEAT} stroke={INK} strokeWidth="0.9" />
            <path d="M12 21c1.3 2 2 3.1 2 4.2a2 2 0 0 1-4 0c0-1.1.7-2.2 2-4.2z" fill={SWEAT} stroke={INK} strokeWidth="0.8" />
          </>
        )}
      </svg>
    </span>
  );
}
