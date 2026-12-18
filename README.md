# CaseRoom

A browser co-op detective party game. Chat with suspects, catch their lies with evidence, and name the culprit before your energy runs out.

All art and audio are code too — portraits are inline SVG, every sound is synthesised with WebAudio. No binary assets in the repo.

## Run it

```bash
npm install
npm run server     # live room server on http://localhost:8080 (WebSocket at /ws)
npm run dev        # http://localhost:5173 — proxies /ws and /health to :8080
npm run build      # typecheck + production build
npm test           # vitest (engine + live server)
```

Run `server` and `dev` in two terminals. Solo play works without the server, but creating or joining a room needs it.

## Configuration

Copy `.env.example` to `.env` and adjust as needed:

| Variable | Default | What it does |
| -------- | ------- | ------------ |
| `PORT` | `8080` | Port the room server listens on |
| `HOST` | `0.0.0.0` | Interface the room server binds to |
| `ALLOWED_ORIGINS` | empty (any) | Comma-separated browser origins allowed to open a WebSocket; set this in production |
| `REDIS_URL` | empty (single instance) | Optional `redis://` or `rediss://` URL to share rooms across multiple server instances |
| `VITE_WS_URL` | same-origin `/ws` | Build-time WebSocket URL for the frontend (e.g. `wss://your-server.example/ws`) |

The server exposes `GET /health` (health flag, cluster mode, uptime, room and player counts) and shuts down cleanly on `SIGINT`/`SIGTERM`.

## Docker

```bash
docker compose up --build   # room server on http://localhost:8080 (with Redis)
```

The image runs the server with Node 22 and has a built-in `HEALTHCHECK` against `/health`. Compose also starts a `redis` service and wires `REDIS_URL` into the server.

## Multi-instance rooms (Redis)

By default rooms live in memory on a single server. Set `REDIS_URL` to share them across several instances:

```bash
REDIS_URL=redis://localhost:6379 npm run server
```

Room snapshots are stored under `caseroom:room:<code>` and change notifications are published on the `caseroom:rooms` channel. A player can create, join or reconnect on any instance; private game state is restored from the shared snapshot without being shown to teammates. Without `REDIS_URL` the server keeps its single-instance in-memory behaviour, and tests use an in-process memory cluster.

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every push and pull request to `main`: `npm ci`, `npm run typecheck`, `npm test` and `npm run build`.

## What's in the demo

- **4 cases**: The Groom Has No Shoes, Who Force-Pushed on Friday?, The Midnight Maggi Heist, Six Minutes of Dark.
- **Full game loop**: Lobby → Briefing → Interrogation → Evidence Board → Accusation → Verdict.
- **Interrogation**: question energy (20), composure, claims, suggested + custom questions, SHOW EVIDENCE picker, a mid-case plot twist (new suspect + clue), search, Goals / Clues / Feed notebook.
- **Game feel**: avatar moods (calm / nervous / cornered), LIE CAUGHT stamp, confetti, WebAudio cues, light + dark theme (auto from OS, persisted).
- **Live rooms** (2–4 detectives, plus late joiners): host creates a room and shares the code, picks the case, marks others ready, and starts. Every detective gets their **own private game** — own screen, suspect chats, clues, energy, clock and verdict. Only room membership, the selected case and **squad chat in the Feed** are shared. Catching a lie never shows on a friend's screen; help each other by typing what you found. Reloading rejoins your seat with your private state intact; if the host drops, another detective takes over.
- **Server-authoritative**: all room moves run on the server against each player's own game state. Question payloads, suspect visibility, evidence unlocks, room controls and chat are validated or authored server-side; clients can't inject notes or fake a verdict.

## Project layout

| Path | What it is |
| ---- | ---------- |
| `shared/protocol.ts` | Typed WebSocket messages + shared room limits |
| `server/config.ts` | Env config + browser origin allowlist |
| `server/snapshot.ts` | Versioned room snapshot schema + JSON codec |
| `server/cluster.ts` | Shared room cluster: in-memory and Redis store/pubsub |
| `server/rooms.ts` | Server-authoritative room manager + cluster sync + action sanitizer |
| `server/server.ts` | Express health app + `ws` gateway, heartbeat, reconnect grace |
| `server/index.ts` | Production entry point (`npm run server`) |
| `Dockerfile` / `docker-compose.yml` | Production image + local compose service |
| `.github/workflows/ci.yml` | CI: typecheck, tests and build on `main` |
| `src/brand.ts` | Game name and copy — rename the game from one file |
| `src/game/types.ts` | Types for cases, suspects, evidence |
| `src/game/cases/` | The four case files |
| `src/game/engine.ts` | Pure game state, actions, scoring, verdict, hints |
| `src/game/live.ts` | Client WebSocket hook: create/join, private state sync, auto-reconnect |
| `src/game/audio.ts` | WebAudio synth + cue beats |
| `src/game/faces.ts` | SVG face parts |
| `src/game/room.ts` | UI room types and seat colours |
| `src/game/storage.ts` | `localStorage` helpers |
| `src/screens/` | Lobby, Party, Briefing, Interrogation, Board, Accuse, Verdict |
| `src/ui/` | Header, Avatar, Icons, Twist modal |
| `src/styles/` | Design tokens, base, components, screens |

`reference/` holds the local HTML prototype and is gitignored — it is not part of the repository.

## Status

Playable demo with live WebSocket rooms, Redis multi-instance sync, Docker and CI. Next: CD deploy configs (Railway + Vercel) and rate limiting.
