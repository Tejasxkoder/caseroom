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
npm run e2e        # Playwright browser tests (boots server + dev server itself)
npm run smoke -- http://localhost:8080   # health + WebSocket smoke check
```

Run `server` and `dev` in two terminals. Solo play works without the server, but creating or joining a room needs it. The first `npm run e2e` on a machine needs `npx playwright install chromium` once to download the test browser.

## Configuration

Copy `.env.example` to `.env` and adjust as needed:

| Variable | Default | What it does |
| -------- | ------- | ------------ |
| `PORT` | `8080` | Port the room server listens on |
| `HOST` | `0.0.0.0` | Interface the room server binds to |
| `ALLOWED_ORIGINS` | empty (any) | Comma-separated browser origins allowed to open a WebSocket; set this in production |
| `REDIS_URL` | empty (single instance) | Optional `redis://` or `rediss://` URL to share rooms across multiple server instances |
| `VITE_WS_URL` | same-origin `/ws` | Build-time WebSocket URL for the frontend (e.g. `wss://your-server.example/ws`) |

The server exposes `GET /health` (health flag, cluster mode, uptime, room and player counts) and shuts down cleanly on `SIGINT`/`SIGTERM`. Each WebSocket connection is rate-limited (30-message burst, 10 messages/sec refill) and server logs are emitted as one JSON object per line.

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

GitHub Actions (`.github/workflows/ci.yml`) runs on every push and pull request to `main`: a `verify` job (`npm ci`, `npm run typecheck`, `npm test`, `npm run build`) and a `Browser E2E` job (`npx playwright install --with-deps chromium`, `npm run e2e`) that starts the room server and Vite dev server automatically.

## Deploy (Railway + Vercel)

The repository ships with deployment configs and a CD workflow:

| Piece | Target | Config |
| ----- | ------ | ------ |
| Room server (Docker + optional Redis) | Railway | `railway.json`, `Dockerfile` |
| Frontend (Vite SPA) | Vercel | `vercel.json` |

### One-time setup

1. **Railway**: create a project and service from this repo (Dockerfile builder), add Redis (or use an external `REDIS_URL`), and set service variables:
   - `ALLOWED_ORIGINS=https://<your-vercel-domain>` (comma-separated)
   - `REDIS_URL=${{Redis.REDIS_URL}}` if you want multi-instance rooms; otherwise omit it for a single instance
   - `PORT` is provided by Railway; the server binds `HOST=0.0.0.0` by default
   Note the public server domain, e.g. `https://caseroom-server.up.railway.app`.
2. **Vercel**: import this repository as a Vite project (root directory = repo root). Add the build-time environment variable `VITE_WS_URL=wss://<railway-domain>/ws`.
3. **GitHub Actions**: add repository secrets and variables:
   - Secrets: `RAILWAY_TOKEN` (Railway project token), `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
   - Variables: `DEPLOY_ENABLED=true`, `RAILWAY_SERVICE=<railway service name>`, `VITE_WS_URL=wss://<railway-domain>/ws`, `SMOKE_URL=https://<railway-domain>`
4. Push to `main`: `CI` runs typecheck, tests and build; when it succeeds, `Deploy` (`.github/workflows/deploy.yml`) publishes the server to Railway, the frontend to Vercel and runs the smoke check against `SMOKE_URL`. Until `DEPLOY_ENABLED=true` is set, the deploy workflow is skipped.

### Smoke check

Run the same check locally or against any deployment:

```bash
npm run smoke -- https://your-server.example
# or: SMOKE_URL=https://your-server.example npm run smoke
```

It verifies `GET /health` returns `ok: true` and creates (then leaves) a throwaway room over WebSocket.

## What's in the demo

- **4 cases**: The Groom Has No Shoes, Who Force-Pushed on Friday?, The Midnight Maggi Heist, Six Minutes of Dark.
- **Full game loop**: Lobby → Briefing → Interrogation → Evidence Board → Accusation → Verdict.
- **Interrogation**: question energy (20), composure, claims, suggested + custom questions, SHOW EVIDENCE picker, a mid-case plot twist (new suspect + clue), search, Goals / Clues / Feed notebook.
- **Game feel**: avatar moods (calm / nervous / cornered), LIE CAUGHT stamp, confetti, WebAudio cues, light + dark theme (auto from OS, persisted).
- **Live rooms** (2–4 detectives, plus late joiners): host creates a room and shares the code or a one-tap **invite link** (`/?room=KX7Q-2M`, which opens the join form prefilled), picks the case, marks others ready, and starts. Every detective gets their **own private game** — own screen, suspect chats, clues, energy, clock and verdict. Only room membership, the selected case and **squad chat in the Feed** are shared. Catching a lie never shows on a friend's screen; help each other by typing what you found. Reloading rejoins your seat with your private state intact; if the host drops, another detective takes over.
- **Keyboard and mobile**: skip link to main content, screen-reader announcements and per-screen document titles, arrow-key notebook tabs, `Escape` closes pickers/help/plot-twist dialog (with focus trap), `/` focuses suspect search, and on narrow screens the game nav docks to the bottom while suspect search stays available.
- **Server-authoritative**: all room moves run on the server against each player's own game state. Question payloads, suspect visibility, evidence unlocks, room controls and chat are validated or authored server-side; clients can't inject notes or fake a verdict.
- **Hardening**: per-connection token-bucket rate limiting on WebSocket messages, env-driven origin allowlist, graceful shutdown and structured JSON logs.

## Project layout

| Path | What it is |
| ---- | ---------- |
| `shared/protocol.ts` | Typed WebSocket messages + shared room limits |
| `server/config.ts` | Env config + browser origin allowlist |
| `server/log.ts` | Structured JSON logger (one object per line) |
| `server/rateLimit.ts` | Token-bucket limiter for WebSocket messages |
| `server/snapshot.ts` | Versioned room snapshot schema + JSON codec |
| `server/cluster.ts` | Shared room cluster: in-memory and Redis store/pubsub |
| `server/rooms.ts` | Server-authoritative room manager + cluster sync + action sanitizer |
| `server/server.ts` | Express health app + `ws` gateway, heartbeat, reconnect grace |
| `server/index.ts` | Production entry point (`npm run server`) |
| `Dockerfile` / `docker-compose.yml` | Production image + local compose service |
| `railway.json` / `vercel.json` | Deploy configs for the server (Docker) and frontend (Vite) |
| `scripts/smoke.mjs` | Post-deploy `/health` + WebSocket room smoke check |
| `.github/workflows/ci.yml` | CI: typecheck, tests, build and browser E2E on `main` |
| `.github/workflows/deploy.yml` | CD: Railway + Vercel + smoke check after CI on `main` |
| `src/brand.ts` | Game name and copy — rename the game from one file |
| `src/game/types.ts` | Types for cases, suspects, evidence |
| `src/game/cases/` | The four case files |
| `src/game/engine.ts` | Pure game state, actions, scoring, verdict, hints |
| `src/game/live.ts` | Client WebSocket hook: create/join, private state sync, auto-reconnect |
| `src/game/audio.ts` | WebAudio synth + cue beats |
| `src/game/faces.ts` | SVG face parts |
| `src/game/room.ts` | UI room types and seat colours |
| `src/game/invite.ts` | Room invite link parsing and building |
| `src/game/storage.ts` | `localStorage` helpers |
| `src/screens/` | Lobby, Party, Briefing, Interrogation, Board, Accuse, Verdict |
| `src/ui/` | Header, Avatar, Icons, Twist modal |
| `src/styles/` | Design tokens, base, components, screens |
| `e2e/` | Playwright specs: solo, live rooms, invite links, settings, mobile + a11y |
| `playwright.config.ts` | Browser test projects and auto-started servers |

`reference/` holds the local HTML prototype and is gitignored — it is not part of the repository.

## Progress

_Last verified: 20 Dec 2026 — `npm test` 45/45, `npm run e2e` 11/11, `npm run typecheck` + `npm run build` clean._

| Area | State | What's there |
| ---- | ----- | ------------ |
| Solo game loop | Done | 4 cases and the full Lobby → Briefing → Interrogation → Evidence Board → Accusation → Verdict loop; 20-question energy, composure, claims, plot twists, hints, stars/XP, replay. |
| Live rooms | Done | 2–4 detectives, server-authoritative moves, per-player private game state, invite links that prefill the join form, reconnect grace, host handover and squad chat in the Feed. |
| Persistence & scaling | Done | Saved name, sound, theme and best results; optional Redis-backed multi-instance rooms and versioned snapshots. |
| Hardening & ops | Done | WebSocket rate limiting, origin allowlist, structured JSON logs, `/health`, graceful shutdown, Docker + Compose, and a post-deploy smoke script. |
| Accessibility & mobile | Done | Skip link, screen-reader announcements, focus-trapped twist dialog, keyboard tabs, `/` search, `Escape` overlays and a docked mobile nav. |
| Tests & CI | Done | 45 Vitest tests, 11 Playwright E2E tests, and GitHub Actions CI covering typecheck, tests, build and browser E2E. |
| Live deployment | Config ready, rollout pending | Railway + Vercel configs and the CD workflow are in place; deployment stays skipped until `DEPLOY_ENABLED=true` and the Railway/Vercel secrets are added. |
| Extra content | Planned | More cases and further polish beyond the four playable cases. |

**Where the code stands:** ~9,100 lines across `src/`, `server/` and `shared/` (plus E2E specs, scripts and CI configs). The playable v1 is code-complete and tested; what remains is live deployment verification with real credentials and optional extra cases/polish.
