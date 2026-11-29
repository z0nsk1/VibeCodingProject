# CLAUDE.md — Category X (working title)

A multiplayer category/letter word game for Android and iOS, for 2–20 players on their own phones.
Read `docs/ARCHITECTURE.md` (the design) and `docs/GAME_RULES.md` (the rules) before making changes.

## Rules

- **TypeScript strict** everywhere. No `any` without a comment explaining why.
- **The server is authoritative** for time, draws, answer acceptance and scoring. Clients render the server's `room:state` snapshot and send intents. They never compute scores themselves.
- **Validate every socket payload** with the zod schemas in `packages/shared/src/events.ts`, on both server and client.
- **Keep game logic in pure functions** in `packages/shared` (normalization, grouping, vetoes, scoring), and cover it with vitest tests. Server classes call these functions.
- **Add or update tests** for every change to logic: `npm test` must pass, and so must `npm run typecheck`.
- **No copyrighted material.** Don't use names, category lists, artwork, sounds or trade dress from existing commercial board games. All content must be original.
- **Translate all UI strings** through i18n (`apps/mobile/src/i18n/{fi,en}.json`). Don't hard-code user-visible text.
- **Update `docs/ARCHITECTURE.md`** when the protocol, state machine or directory layout changes.

## Layout

```
packages/shared   types, zod event schemas, constants, normalize.ts, scoring.ts (+ tests)
apps/server       Node 22 + Socket.IO: RoomManager, GameRoom state machine, handlers, category packs
apps/mobile       Expo + expo-router app: routes in src/app/, src/net/, store/ (Zustand), i18n/, components/, theme/
docs/             ARCHITECTURE.md, GAME_RULES.md, prompts/ (step-by-step build prompts)
```

## Commands

- `npm run dev:server`: start the server with tsx watch
- `npm run dev:mobile`: start Expo. Set `SERVER_URL` to your PC's LAN IP to test on phones.
- `npm test`: run vitest across workspaces
- `npm run typecheck`: run tsc across workspaces
- `npm run tokens`: total Claude Code token usage for this project, read from the local session logs
- `npm run lint` / `npm run format`: ESLint and Prettier
- In `apps/mobile`: always add packages with `npx expo install <pkg>` so versions match the SDK; check with `npx expo-doctor`
