# Build prompts

Run these prompts in order, one per AI session or step. After each step:

1. Run `npm test` and `npm run typecheck`.
2. Play-test whatever is playable so far.
3. Commit.

Only then move on to the next prompt.

| #   | Prompt                                               | Result                                               |
| --- | ---------------------------------------------------- | ---------------------------------------------------- |
| 00  | [Project rules](00-project-rules-claude-md.md)       | CLAUDE.md (already created; re-run it to regenerate) |
| 01  | [Monorepo scaffold](01-monorepo-scaffold.md)         | Workspaces, tooling, empty apps                      |
| 02  | [Shared domain & rules](02-shared-domain-rules.md)   | Types, schemas, normalization, scoring + tests       |
| 03  | [Server game engine](03-server-game-engine.md)       | GameRoom state machine + tests                       |
| 04  | [Server networking](04-server-networking.md)         | Socket handlers, reconnect, 20-client test           |
| 05  | [Category packs](05-category-packs.md)               | Original fi/en categories                            |
| 06  | [Mobile app shell](06-mobile-app-shell.md)           | Screens, store, socket client, i18n                  |
| 07  | [Lobby & joining](07-lobby-joining.md)               | Create/join/QR/lobby settings                        |
| 08  | [Gameplay screens](08-gameplay-screens.md)           | Play, review, results, final                         |
| 09  | [Polish & accessibility](09-polish-accessibility.md) | Theme, sounds, a11y                                  |
| 10  | [Deployment](10-deployment.md)                       | Docker/Fly.io server, EAS builds                     |

The first playable milestone is after prompt 08: run the server locally and play over Wi-Fi with Expo Go.
