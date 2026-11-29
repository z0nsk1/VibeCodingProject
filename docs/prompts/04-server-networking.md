# Prompt 04 — Server networking

Start the session with: _Read CLAUDE.md and docs/ARCHITECTURE.md first._

Wire socket.io handlers to GameRoom. Validate every incoming payload with the shared zod schemas; reply with `error` events on failure. Enforce host-only actions, the 20-player limit, unique display names, and name length. Issue playerId + sessionToken on join and support reconnect within 60s keeping score; transfer host if host leaves. Broadcast room:state on every change. Add rate limiting per socket. Write an integration test that spins up the server and simulates 20 socket clients playing a full 3-round game.
