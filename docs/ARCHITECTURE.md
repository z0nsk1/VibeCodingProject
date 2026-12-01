# Architecture — Category X (working title)

> Source of truth for the design. Update this file when the design changes.

## 1. Architecture

```
 ┌──────────── Phone (Expo app) ────────────┐        ┌──────── Node server ────────┐
 │ Screens ─ Zustand store ─ socket client  │◄─WSS──►│ Socket.IO gateway           │
 │   ▲            ▲                         │        │   │                         │
 │   └ i18n (fi/en)  AsyncStorage (session) │        │ RoomManager (in-memory Map) │
 └──────────────────────────────────────────┘        │   └ GameRoom (state machine)│
                 ▲                                    │        ├ timers (server clock)
                 └──── packages/shared ───────────────┤        ├ scoring/normalize   │
                       (types, zod event schemas,     │        └ category packs      │
                        normalize(), score(), consts) └─────────────────────────────┘
```

**Principles**

- **The server is the authority.** It draws categories and letters, owns the deadline, accepts or rejects submissions, and computes scores. Clients only render the state they receive and send intents.
- **Logic is shared.** The `packages/shared` package holds the event schemas (zod), types, `normalizeAnswer()` and `scoreRound()` as pure functions. Both sides import it, and unit tests cover it.
- **Clocks stay in sync.** The server sends `roundEndsAt` (epoch ms) plus its `serverNow`. The client computes the offset and counts down locally. The server accepts submissions until `roundEndsAt + 500ms` to absorb network latency.
- **No database in v1.** Rooms live in memory and expire after 30 min idle. Category packs are JSON files in the repo. Redis or Postgres can come later if needed.
- **Reconnects are handled.** On join, each client gets a `playerId` + `sessionToken` saved in AsyncStorage. A player who drops can rejoin within 60 s and keeps their score.

### Game state machine (per room)

`LOBBY → ROUND_COUNTDOWN (3s) → ANSWERING (N s) → REVIEW (veto, ~15s) → ROUND_RESULTS (5s) → next round … → GAME_OVER → LOBBY`

- **LOBBY:** the host creates a room and gets a 4-letter code (plus a QR code). The host sets the language (fi/en), the number of rounds (default 10), the answer time (default 15 s, range 5–60) and the veto on/off setting. Joining is allowed for 2–20 players.
- **ANSWERING:** each player submits one answer, and can resubmit until the deadline (the last one counts). Players with no answer score 0.
- **REVIEW:** everyone sees the grouped answers. Each player can flag answers other than their own. An answer is rejected if more than 50% of the other connected players flag it. The phase ends early when everyone presses "done".
- **Scoring:** an answer counts as valid if it is non-empty, starts with the letter after normalization, and wasn't vetoed. Valid answers whose normalized form appears exactly once earn 1 point. Duplicates score 0 for every player who gave them.

**Engine details** (`apps/server/src/GameRoom.ts`):

- **Joining:** new players can only join in the LOBBY. Rejoining with a `sessionToken` works in any phase.
- **Countdown:** the category and letter stay hidden from snapshots during ROUND_COUNTDOWN, so nobody gets a head start.
- **Review skipped:** REVIEW is skipped when veto is off or nobody answered.
- **Disconnects:** a disconnected player keeps their seat for 60 s while the game keeps running, then is removed. If the host is removed, the next connected player becomes host. If fewer than 2 players remain during a game, it jumps to GAME_OVER.
- **Restart:** `game:restart` (host, from GAME_OVER) returns to the LOBBY with the same players and resets scores.
- **Room cleanup:** RoomManager deletes a room as soon as it's empty, and sweeps out rooms idle for 30 min every minute.

### Answer normalization (shared, unit-tested)

1. Trim and collapse whitespace, then lowercase with the correct locale (`fi` / `en`).
2. Strip punctuation and leading articles ("the ", "a ", "an " for en).
3. Compare with diacritics folded, but keep `ä`, `ö` and `å` distinct in Finnish.
4. Check the starting letter against the raw first letter (Ä ≠ A in fi).
5. Optional v1.1: Levenshtein ≤ 1 for words of 6+ characters, so typos still count as the same answer.

### Socket.IO events (zod-validated on both sides)

Defined in `packages/shared/src/events.ts`; types are inferred from the schemas.

| Client → Server                                        | Server → Client                                                |
| ------------------------------------------------------ | -------------------------------------------------------------- |
| `room:create {name, lang}`                             | `room:state {RoomSnapshot}` (full state, sent on every change) |
| `room:join {code, name, sessionToken?}`                | `room:joined {code, playerId, sessionToken}`                   |
| `room:settings {…partial settings}` (host only)        | `room:kicked {}`                                               |
| `game:start {}` (host only)                            | `error {code, message}`                                        |
| `game:restart {}` (host only, from GAME_OVER)          |                                                                |
| `answer:submit {roundId, text}` (empty text clears it) |                                                                |
| `review:flag {roundId, answerKey, flagged}`            |                                                                |
| `review:done {roundId}`                                |                                                                |
| `room:leave {}`, `room:kick {playerId}` (host only)    |                                                                |

**The snapshot is the only source of game state.** There are no separate round-start, review or results events; the client reacts to `phase`, `round`, `phaseEndsAt`, `review` and `results` in `room:state`. The server tailors the snapshot per player: other players' answers are never sent before REVIEW, and `me` carries the player's own answer and flags. With 20 players the payload stays small.

### Category & letter data

- `server/data/categories.fi.json` and `categories.en.json` each hold 300+ original categories (`{id, text, difficulty}`).
- Letter pools are defined in `shared/constants.ts`:
  - **fi:** A B D E H I J K L M N O P R S T U V Y Ä Ö (no C, Q, W, X, Z, Å)
  - **en:** A–Z without Q, U, V, X, Y, Z
- The server avoids repeating a category within a game and the same letter twice in a row.

---

## 2. Directory structure (npm workspaces monorepo)

```
VibeCodingProject/
├─ package.json              # workspaces: apps/*, packages/*
├─ tsconfig.base.json
├─ .eslintrc / .prettierrc
├─ CLAUDE.md                 # project rules for AI sessions (see prompt 0)
├─ docs/
│  ├─ GAME_RULES.md
│  ├─ ARCHITECTURE.md        # this plan, kept up to date
│  └─ prompts/               # the prompt sequence below, one file each
├─ packages/
│  └─ shared/
│     ├─ src/
│     │  ├─ types.ts          # Room, Player, Round, Phase, Settings
│     │  ├─ events.ts         # zod schemas + event name constants
│     │  ├─ constants.ts      # letter pools, limits (MAX_PLAYERS=20), timings
│     │  ├─ normalize.ts      # normalizeAnswer(), startsWithLetter()
│     │  └─ scoring.ts        # groupAnswers(), applyVetoes(), scoreRound()
│     └─ test/                # vitest unit tests
├─ apps/
│  ├─ server/
│  │  ├─ src/
│  │  │  ├─ index.ts          # http + socket.io bootstrap, /health
│  │  │  ├─ RoomManager.ts    # create/find/expire rooms, code generation
│  │  │  ├─ GameRoom.ts       # state machine, timers, snapshot()
│  │  │  ├─ handlers.ts       # socket event → GameRoom method, validation
│  │  │  └─ categories.ts     # load packs, draw without repeats
│  │  ├─ data/categories.{fi,en}.json
│  │  ├─ test/                # GameRoom tests with fake timers, socket integration test
│  │  └─ Dockerfile
│  └─ mobile/                 # Expo SDK 58 (expo-router), see apps/mobile/AGENTS.md
│     ├─ src/
│     │  ├─ app/              # routes only (expo-router convention since SDK 58)
│     │  │  ├─ _layout.tsx    # root Stack
│     │  │  ├─ index.tsx      # Home: name, Create / Join
│     │  │  ├─ join.tsx       # enter code / scan QR
│     │  │  └─ room/[code]/
│     │  │     ├─ lobby.tsx
│     │  │     ├─ play.tsx    # category, letter, countdown, input
│     │  │     ├─ review.tsx  # grouped answers + flag buttons
│     │  │     ├─ results.tsx # round + total scores
│     │  │     └─ final.tsx   # podium, play again
│     │  ├─ net/socket.ts     # singleton client, reconnect, clock offset
│     │  ├─ store/gameStore.ts# Zustand: room snapshot, me, connection status
│     │  ├─ i18n/{fi,en}.json + index.ts
│     │  ├─ components/       # Timer, LetterTile, PlayerList, ScoreRow, Button
│     │  └─ theme/            # colors, typography (original design)
│     ├─ assets/              # original icon, splash, sounds
│     ├─ app.config.ts        # reads SERVER_URL from env into extra.serverUrl
│     └─ eas.json             # added in prompt 10
```

**Stack:** Expo SDK (latest stable), expo-router, TypeScript strict, Zustand, socket.io-client, zod, i18next, react-native-qrcode-svg, expo-camera (QR scan), expo-haptics, expo-av (sounds). The server uses Node 22, socket.io, tsx for dev, vitest, and deploys to Fly.io or Render via Docker.
