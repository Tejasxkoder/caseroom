# CaseRoom

A browser co-op detective party game. Chat with suspects, catch their lies with evidence, and name the culprit before your energy runs out.

All art and audio are code too — portraits are inline SVG, every sound is synthesised with WebAudio. No binary assets in the repo.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
npm test           # vitest
```

## What's in the demo

- **4 cases**: The Groom Has No Shoes, Who Force-Pushed on Friday?, The Midnight Maggi Heist, Six Minutes of Dark.
- **Full game loop**: Lobby → Briefing → Interrogation → Evidence Board → Accusation → Verdict.
- **Interrogation**: question energy (20), composure, claims, suggested + custom questions, SHOW EVIDENCE picker, a mid-case plot twist (new suspect + clue), search, Goals / Clues / Feed notebook.
- **Game feel**: avatar moods (calm / nervous / cornered), LIE CAUGHT stamp, confetti, WebAudio cues, light + dark theme (auto from OS, persisted).
- **Improvements over the prototype**: evidence board with strong leads vs loose threads, twist warning on the accuse screen, verdict recap copy, badges, best score per case saved in `localStorage`, responsive layout for narrow windows.
- **Practice rooms**: create a room, copy the code, add practice bots. The room server is scaffolded in `server/`; wiring the browser to it is next.

## Project layout

| Path | What it is |
| ---- | ---------- |
| `src/brand.ts` | Game name and copy — rename the game from one file |
| `src/game/types.ts` | Types for cases, suspects, evidence |
| `src/game/cases/` | The four case files |
| `src/game/engine.ts` | Pure game state, actions, scoring, verdict, hints |
| `src/game/audio.ts` | WebAudio synth + cue beats |
| `src/game/faces.ts` | SVG face parts |
| `src/game/room.ts` | Practice room codes and seats |
| `src/game/storage.ts` | `localStorage` helpers |
| `src/screens/` | Lobby, Party, Briefing, Interrogation, Board, Accuse, Verdict |
| `src/ui/` | Header, Avatar, Icons, Twist modal |
| `src/styles/` | Design tokens, base, components, screens |

`reference/` holds the local HTML prototype and is gitignored — it is not part of the repository.

## Status

Playable local demo with tests and the room server in place. Next: wire the browser up to live rooms.
