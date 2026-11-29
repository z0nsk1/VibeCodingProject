# Prompt 02 — Shared domain & rules

Start the session with: *Read CLAUDE.md and docs/ARCHITECTURE.md first.*

In packages/shared implement types (Room, Player, Settings, Phase, Round, Submission), constants (MAX_PLAYERS=20, letter pools for fi and en, default timings), zod schemas for every socket event in docs/ARCHITECTURE.md, normalizeAnswer(text, lang), startsWithLetter(text, letter, lang), groupAnswers(), applyVetoes(), scoreRound(). Scoring: 1 point for a valid answer whose normalized form is unique; duplicates, empty, wrong-letter, vetoed or late answers get 0. Finnish: keep ä/ö distinct from a/o. Write thorough vitest tests, including edge cases (whitespace, case, articles, accents, 20 players all duplicating).
