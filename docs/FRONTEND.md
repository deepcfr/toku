# Toku Frontend Architecture (`FRONTEND.md`)

Frontend engineering guide for `@toku/client` ([apps/web](file:///Users/deep/Dev/toku/apps/web)).

---

## 1. Stack & Workspace Details

- **Package Name:** `@toku/client` (filter Turbo/Bun commands with `--filter @toku/client`, not `@toku/web`).
- **Core Libraries:** React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), `shadcn/ui` (`base-nova` / Base UI + HugeIcons), TanStack Query, React Router 7, Lenis smooth scroll, Hono RPC (`hc<ApiType>`).
- **Dev & Preview Configuration ([vite.config.ts](file:///Users/deep/Dev/toku/apps/web/vite.config.ts)):**
  - Dev server runs on port `5173`, preview server on port `4173`.
  - Both proxy `/v1/api` (HTTP + WebSockets) to `http://127.0.0.1:8080` (matching `@toku/env`'s default `PORT=8080`) and allow `.trycloudflare.com` host headers for local sharing tunnels.

---

## 2. Client Library Modules (`apps/web/src/lib/`)

| Module                                                                                | Purpose                                                                                                                                                                                                                                                |
| :------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [api.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/api.ts)                         | Typed Hono RPC client (`hc<ApiType>("/")`) communicating with `@toku/api`.                                                                                                                                                                             |
| [signed-client.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/signed-client.ts)     | Shared Ed25519 request-signing helper (`signIdentityAction`) generating `x-toku-pub` / `x-toku-ts` / `x-toku-sig` auth payloads, plus `createClientSecretAndHash`.                                                                                     |
| [share.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/share.ts)                     | Zero-knowledge `#fragment` URL builders (`buildShareUrl`), Web Share API (`navigator.share`) + clipboard fallback, 6-char pairing drops, and sealed X25519 direct invites.                                                                             |
| [push.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/push.ts)                       | Browser push capability detection (including iOS Safari `needsIosHomeScreen`), Service Worker registration (`/sw.js`), and signed `PushManager` subscribe/unsubscribe flows.                                                                           |
| [dashboard.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/dashboard.ts)             | Browser-local Dashboard continuity (`loadDashboardHistory`, `upsertDmPeerHistory`, `upsertSavedRoomHistory`, `reopenOrStartDmWithPeer`) keyed strictly by `pubKeyHash` in `localStorage`.                                                              |
| [presence.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/presence.ts)               | Global 20s presence heartbeat (`sendPresenceHeartbeat`, `clearPresence`), Ghost Mode preference persistence (`getGhostMode` / `setGhostMode`), Dashboard batch green-dot queries, and binary `0x06 PRESENCE_PING` encoder (`encodeRoomPresenceFrame`). |
| [lobby.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/lobby.ts)                     | Open Lobby client helpers (`fetchOpenLobby`, `setDiscoverableInLobby`, `startQuickDmMatch`, `cancelQuickDmMatch`, `publishRoomToLobby`, `unpublishRoomFromLobby`).                                                                                     |
| [inbox.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/inbox.ts)                     | Signed `@handle` claim/lookup/release, Hashcash + X25519 anonymous question submission, throwaway reply receipts (`#rk=` fragment + `localStorage`), `INBOX_REPLY` Web Push opt-in, and owner inbox/reply helpers.                                     |
| [identity.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/identity.ts)               | Browser-local `Ed25519` keypair store (`loadOrCreateIdentity`, `rerollLocalIdentity`, `syncIdentityDirectory`).                                                                                                                                        |
| [sessions.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/sessions.ts)               | Timed room & 1:1 DM creation/join helpers (`createTimedRoom`, `createDirectDmSession`, `joinRoomWithSecret`, `parseJoinInput`, `resolvePairingCodeToPath`).                                                                                            |
| [channel-crypto.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/channel-crypto.ts)   | Hybrid `X25519 + AES-256-GCM` (DM) and `HKDF + AES-256-GCM` (group room) envelope seal/open, deterministic 6-byte `Safety Code` derivation (`computeSafetyCode`), and burn/whisper payload metadata.                                                   |
| [channel-ws.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/channel-ws.ts)           | Stateful `0xaa` binary WebSocket client (`JOIN_ROOM`, `CHAT_MESSAGE`, `KEY_EXCHANGE`, `DELIVERY_ACK`, `PRESENCE_PING`, `ROOM_STATE`, `ERROR`) with exponential backoff reconnect and automatic Ghost Mode heartbeats.                                  |
| [channel-actions.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/channel-actions.ts) | Signed REST helpers for room metadata, member X25519 keyring sync, per-message server burn eviction (`DELETE /messages/:msgId`), clean leave, and mutual purge (`DELETE /rooms/:token`).                                                               |

---

## 3. PWA & Service Worker

- [manifest.webmanifest](file:///Users/deep/Dev/toku/apps/web/public/manifest.webmanifest) & Apple Home Screen tags in [index.html](file:///Users/deep/Dev/toku/apps/web/index.html) enable standalone PWA installation required for iOS Safari Web Push.
- [sw.js](file:///Users/deep/Dev/toku/apps/web/public/sw.js) receives strictly opaque `{ type, channelToken, ts }` push events, displays zero-plaintext alerts (`New encrypted message`, `New private invite`), and routes taps to `/dm/:token`, `/room/:token`, or `/dashboard`.

---

## 4. Landing Page & Product Routes

### Implemented Landing Page Bands (`/` in [HomePage.tsx](file:///Users/deep/Dev/toku/apps/web/src/pages/HomePage.tsx))

- `[0]` [Navbar.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/Navbar.tsx) + [TokuLogo.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/TokuLogo.tsx)
- `[1]` [Hero.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/hero/Hero.tsx) + [CipherLock.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/hero/cipher-lock/CipherLock.tsx) (**do not modify `CipherLock` SVG/isometric geometry**)
- `[2]` [ChannelModes.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/ChannelModes.tsx) + [Schematics.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/channel-modes/Schematics.tsx)
- `[3]` [InboxSpotlight.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/InboxSpotlight.tsx) (Hashcash simulation + client Canvas/SVG PNG card exporter in `card-export.ts`)
- `[4]` [DirectMessagesSpotlight.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/DirectMessagesSpotlight.tsx) (`Direct Link` / `Random 1:1` / `Open Pool` tabs, Ghost Mode toggle, burning drops, blackout, mutual purge)
- `[5]` [HowItWorks.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/HowItWorks.tsx)
- `[6]` [WireInspector.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/WireInspector.tsx)
- `[7]` [ClosingFooter.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/ClosingFooter.tsx) (button CTAs without anchor scroll-ups, single-cursor `CornerFrame` trace, `deepcfr` footer signature) + [progressive-blur.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/ui/progressive-blur.tsx)

### Wired Product Routes ([App.tsx](file:///Users/deep/Dev/toku/apps/web/src/App.tsx) + [SiteLayout.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/SiteLayout.tsx))

- `/` uses `<SiteLayout showNavbar />` (`minmax(0, 48rem)` column with landing [Navbar.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/Navbar.tsx)); all internal routes (`/dashboard`, `/lobby`, `/match`, `/ask/:handle`, `/dm/:token`, `/room/:token`) use `<SiteLayout wide />` (`minmax(0, 68rem)` framed workspace without the landing navbar).
- `/dashboard`, `/lobby`, & `/match` ([DashboardPage.tsx](file:///Users/deep/Dev/toku/apps/web/src/pages/DashboardPage.tsx)): Minimal identity header (`DashboardIdentityHeader` with shadcn `AlertDialog` reroll confirmation), Session Launcher modal (`1:1 DM` & `Group Room`), `Chats & Rooms` (direct invites, live green-dot peers/rooms, link/pairing/`@handle` joiner), `Open Lobby` (2-way Random 1:1 Quick Match auto-entering `/dm/:token?match=1` + live public pool), and `Inbox & Handle` (claim `@handle` + display name, fetch & sweep questions, `AlertDialog` release/block confirmations, anonymous replies, PNG Question Card export).
- `/ask/:handle` ([AskPage.tsx](file:///Users/deep/Dev/toku/apps/web/src/pages/AskPage.tsx)): Account-free Hashcash submissions, 1-tap throwaway `replyPubKey` Web Push, `#rk=` receipt links, and reply dead-drop decryption.
- `/dm/:token` & `/room/:token` ([ChannelPage.tsx](file:///Users/deep/Dev/toku/apps/web/src/pages/ChannelPage.tsx) + [components/channel](file:///Users/deep/Dev/toku/apps/web/src/components/channel/ChannelHeader.tsx)): Real-time `0xaa` binary WebSocket chat with `#fragment` + passphrase unlock (`PassphraseGate`), `SafetyDrawer` (`KeyIdenticon` & shared Safety Code), live Ghost Mode toggle, `BlackoutVeil` window focus guard, hold/tap-to-reveal whispers, per-message SVG burn timers with Bayer dither dissolve (`DmDitherDissolveOverlay`) + server eviction, mutual `AlertDialog` `[Purge]`, and 1-click `[Next]` stranger skip/rematch (`?match=1`).
