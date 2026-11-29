# Prompt 03 — Server game engine

Start the session with: *Read CLAUDE.md and docs/ARCHITECTURE.md first.*

Implement RoomManager and GameRoom in apps/server. GameRoom is a state machine LOBBY → ROUND_COUNTDOWN → ANSWERING → REVIEW → ROUND_RESULTS → … → GAME_OVER, driven by server timers. Draw categories without repeats and avoid repeating letters back to back. Accept submissions until roundEndsAt + 500ms; last submission wins. Veto: an answer is rejected when > 50% of the other connected players flag it; REVIEW ends early when all press done. Expose snapshot() that hides other players' answers during ANSWERING. Room codes are 4 uppercase letters; rooms expire after 30 min idle. Unit-test with vitest fake timers.
