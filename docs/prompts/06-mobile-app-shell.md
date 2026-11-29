# Prompt 06 — Mobile app shell

Start the session with: *Read CLAUDE.md and docs/ARCHITECTURE.md first.*

In apps/mobile set up expo-router screens: Home, Join, Lobby, Play, Review, Results, Final. Add i18n (i18next) with fi and en, Zustand gameStore, and src/net/socket.ts: singleton socket.io client using SERVER_URL from app.config.ts, auto-reconnect with stored sessionToken (AsyncStorage), clock offset from serverNow. Navigation follows room.phase from the server snapshot. Show a connection-lost banner.
