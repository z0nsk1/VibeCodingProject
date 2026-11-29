# Prompt 00 — Project rules (CLAUDE.md)

Start the session with: _Read CLAUDE.md and docs/ARCHITECTURE.md first._

Create CLAUDE.md for this monorepo. Rules: TypeScript strict everywhere; server is authoritative for time and scoring; all socket payloads validated with zod schemas from packages/shared; game logic lives in pure functions in packages/shared with vitest tests; no copyrighted names, category lists or art from existing board games; UI strings only via i18n (fi, en). Describe the directory layout from docs/ARCHITECTURE.md.
