# Prompt 01 — Monorepo scaffold

Start the session with: *Read CLAUDE.md and docs/ARCHITECTURE.md first.*

Set up an npm-workspaces monorepo with packages/shared (TS library + vitest), apps/server (Node 22, socket.io, tsx dev script, /health endpoint) and apps/mobile (Expo latest SDK with expo-router, TypeScript). Add a root tsconfig.base.json, ESLint and Prettier, and root scripts: dev:server, dev:mobile, test, typecheck. Make shared importable from both apps (configure Metro for the monorepo). Verify `npm run typecheck` and `npm test` pass.
