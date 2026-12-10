# AGENTS.md

Repository specification, architecture invariants, and operating guidelines for developers and AI agents working on `toku`.

---

## 1. Project Overview

`toku` (`trytoku.xyz`) is an anonymous, end-to-end encrypted (E2EE), ephemeral communication platform built on a zero-knowledge server architecture. It supports three private communication channels with zero accounts: **ephemeral group rooms (`rm_`)**, **1:1 direct messages (`dm_`)**, and **zero-knowledge anonymous public inboxes (`trytoku.xyz/ask/:handle`)** with shareable reply cards.

- **Zero-Knowledge**: Servers and databases never see plaintext message contents or private keys. The backend strictly routes and stores encrypted binary payloads (ciphertext + AES-GCM auth tag + 12-byte IV).
- **Identity Model**: No usernames, passwords, or emails. Users generate keys in browser memory and are identified strictly by their cryptographic `pubKeyHash` (derived from their public identity key).
- **Custom Binary Wire Protocol**: All client WebSocket communication uses raw binary frames (`Uint8Array`) parsed via `DataView` with strict bounds checking. No JSON is transmitted over client WebSockets.
- **Channel Lifespans (Rooms vs. 1:1 DMs)**: Ephemeral group rooms (`rm_`) have fixed, non-extending lifespans from 60 seconds up to 7 days (`15m`, `1h`, `24h`, `7d`). 1:1 Direct Messages (`dm_`) are long-lived (`expires_at = NULL`, no forced TTL) and persist until cleared via mutual instant Purge, while per-message burn timers self-destruct locally and purge ciphertext from the relay; anonymous inbox payloads sweep automatically after read.
- **Core Technology Stack**: Bun runtime, Turborepo, Hono (REST API + `@hono/bun` WebSockets), Redis (ioredis), PostgreSQL (postgres.js), BullMQ.

---

## 2. Workspaces & Monorepo Topology

Package manager is **Bun only** (`devEngines.packageManager` pins Bun; lockfile is `bun.lock`). Never use npm, pnpm, or yarn.

### Applications (`apps/`)

- `apps/api` (`@toku/api`): Hono HTTP REST lifecycle API + real-time WebSocket gateway via `@hono/bun`.
- `apps/worker` (`@toku/worker`): Background worker consuming BullMQ queues (ephemeral room cleaner, message sweeper, push delivery processing).
- `apps/web` (`@toku/client`): Frontend client built with Vite, React, Tailwind CSS v4, shadcn/ui (Base UI), TanStack Query, React Router, and Hono RPC.
  > [!NOTE]
  > Note directory name vs. package name: Directory is `apps/web`, but package name is `@toku/client`. Filter by `@toku/client`.

### Shared Packages (`packages/`)

- `packages/crypto` (`@toku/crypto`): Cryptographic primitives (`AES-GCM` via WebCrypto, `Ed25519` signatures, `X25519` key agreement, `SHA-256`, `PBKDF2`, `HKDF`).
- `packages/protocol` (`@toku/protocol`): Binary wire protocol encoder and decoder (`Uint8Array`, `DataView`, magic byte `0xaa`).
- `packages/redis` (`@toku/redis`): Redis client (ioredis), presence leases, room Pub/Sub fanout, offline hash inbox queue.
- `packages/db` (`@toku/db`): PostgreSQL driver (postgres.js), migrations runner (`bun run db:migrate`), schema types.
- `packages/env` (`@toku/env`): Type-safe zod schema validation for environment variables.
- `packages/typescript-config` (`@toku/typescript-config`): Shared TypeScript configurations (`base.json`, `node.json`, `vite-react.json`).
- `packages/eslint-config` (`@toku/eslint-config`): Shared ESLint configurations (`/base` for backend/shared, `/react` for Vite React).

---

## 3. Development Commands & Operations

### Monorepo Tasks (via Turborepo)

- `bun run dev`: Start all apps in watch/development mode.
- `bun run build`: Build all packages and applications (`dist/**`).
- `bun run check-types`: Monorepo typechecking across all workspaces (`tsc --noEmit`).
- `bun run lint`: Run ESLint across all workspaces.
- `bun run lint:fix`: Run ESLint with auto-fix enabled across all workspaces.
- `bun run format`: Format repository files with Prettier.
- `bun run format:check`: Check formatting without modifying files.
- `bun run test`: Run test suites across all workspaces (`test` depends on `^build`).
- `bun run db:migrate`: Run PostgreSQL migrations inside `@toku/db` using root `.env`.

### Single Workspace Targeting

Target individual workspaces using the `--filter` flag:

- `bun run --filter @toku/api dev`
- `bun run --filter @toku/api test`
- `bun run --filter @toku/client lint -- --fix`
- `bun run --filter @toku/db db:migrate`

### Local Infrastructure

Local dependencies run through Docker:

- `docker compose up -d postgres redis`: Start PostgreSQL (port `5432`) and Redis (port `6379`).

---

## 4. Code Quality, Formatting & Tooling Invariants

### ESLint

- **Pinned to ESLint 9**: ESLint is pinned to v9 repo-wide because `eslint-plugin-react` (used in `@toku/eslint-config/react`) caps peer support at ESLint 9. Do not bump root ESLint to v10 until upstream plugin support lands.
- **`eslint-plugin-only-warn`**: Base config uses `eslint-plugin-only-warn`. All rule violations report as warnings, so `lint` commands exit with code `0` even if code contains lint warnings. Always read the command output; do not rely solely on the exit code.

### TypeScript

- **Shared Strictness (`base.json`)**: Configures `strict: true` and `noUncheckedIndexedAccess: true`. Indexing arrays or records returns `T | undefined`.
- **Backend Packages**: Extend `@toku/typescript-config/node.json` (`NodeNext` module resolution, declaration emission).
- **Frontend Packages**: Extend `@toku/typescript-config/vite-react.json` (`bundler` module resolution, DOM libs, `vite/client` types, `noEmit: true`).

### Prettier & Formatting

- **Configuration Settings**: Double quotes (`"singleQuote": false`), `arrowParens: "avoid"`, ES5 trailing commas (`"trailingComma": "es5"`), 80-character print width.
- **Import Sorting**: Uses `@ianvs/prettier-plugin-sort-imports` with import order:
  `["^bun$", "<THIRD_PARTY_MODULES>", "^@toku/(.*)$", "^[./]"]`.
  > [!WARNING]
  > Never switch to the unscoped `prettier-plugin-sort-imports`. It is an incompatible fork without `importOrder` support that silently ignores options and breaks grouping.
- **Tailwind Plugin**: `prettier-plugin-tailwindcss` sorts utility classes automatically.
- **Pre-commit Hooks**: Husky + lint-staged runs per-workspace `lint --fix` and Prettier on staged files. Run `bun run format` to ensure clean commits.

### Turborepo Rules

- `test` depends on `^build`.
- `build` outputs to `dist/**`.
- Undeclared environment variables in builds trigger `turbo/no-undeclared-env-vars`. Declare required variables in [turbo.json](file:///Users/deep/Dev/toku/turbo.json). Root `.env*` files are recognized build inputs.

---

## 5. Architectural & Protocol Invariants

### Database (PostgreSQL)

- **Pure `snake_case`**: All table names and column names must be pure `snake_case` across SQL migrations and raw queries.
- **No Automatic CamelCase**: `postgres.camel` is disabled. Database rows match SQL columns directly.
- **Standard Column Naming**: The message identifier column is named `message_id` across all tables, types, and queries (never `msg_id`).
- **Cascade Deletes**: All room-dependent data (messages, participants, delivery receipts) must reference `rooms(token)` with `ON DELETE CASCADE`. Destroying or expiring a room cleans up all associated records automatically.
- **Partial Index Optimization**: Queries fetching pending offline messages rely on partial index `idx_delivery_pending_recipient` (`WHERE delivered_at IS NULL`).
- **Inline Ban Lookups**: Sockets and inbound messages verify sender status against the `active_bans` index (`WHERE expires_at > NOW()`).

### Binary Wire Protocol

- **Magic Byte**: Every valid WebSocket binary frame must begin with magic byte `0xaa` (`PROTOCOL_MAGIC_BYTE`).
- **Zero JSON**: No JSON is transmitted across client WebSockets. All frames use `Uint8Array` with `DataView` offsets and bounds checking.
- **Opcode Specification**:
  - `0x01`: `JOIN_ROOM`
  - `0x02`: `LEAVE_ROOM`
  - `0x03`: `CHAT_MESSAGE`
  - `0x04`: `KEY_EXCHANGE`
  - `0x05`: `DELIVERY_ACK`
  - `0x06`: `PRESENCE_PING`
  - `0x07`: `ROOM_STATE`
  - `0x08`: `ERROR`

### Redis Transit & In-Memory State

- **Atomic Room Creation & TTLs**: Group room keys (`toku:room:<token>`, `toku:room:<token>:members`, `toku:room:<token>:keys`) are created atomically with `durationSeconds` (60s to 7d = `604800s`). Long-lived 1:1 DMs (`isDm: true`) omit Redis TTL (`remainingSeconds === -1` -> `null`, `lifetime_seconds = "0"`). On join/leave (`addMember` / `removeMember`), `redis.ttl` checks reject `-2` (missing) and `0`, permit `-1` (persistent DM) without adding an expiration, and restamp positive TTLs so room lifespans never extend.
- **Presence Leases & Ghost Mode**: Both room-scoped heartbeat leases (`toku:presence:<token>:<pubKeyHash>`) and global dashboard leases (`toku:user-presence:<pubKeyHash>`) carry a 20-second TTL renewed periodically (~7s heartbeats). Storing `"1"` exposes visible green-dot availability (`ROOM_STATE 0x07` + `POST /v1/api/presence/query`), whereas `"ghost"` keeps WebSocket message routing alive (`isUserConnected`) while hiding the user from green dots, `ROOM_STATE` rosters, and the Open Lobby.
- **Open Lobby & 1:1 Quick Match**: Opt-in non-ghost discoverable peers (`toku:lobby:peers` + `toku:lobby:peer:<hash>`, 25s TTL), atomic 1:1 quick-match pairing (`toku:lobby:match`, 30s TTL), and opt-in public rooms (`toku:lobby:rooms` + `toku:lobby:room:<token>`, synced to room TTL) let first-time visitors start DMs or join rooms without sharing links on external apps.
- **Offline Inbox Hash**: Undelivered messages for offline room members buffer in Redis Hash `toku:offline:<recipientHash>` under field `<roomToken>:<messageId>` with a 10-minute sliding TTL (`EXPIRE 600`).
- **Identity Directory & Cross-Device Invites**:
  - Public key cards (`toku:identity:<pubKeyHash>`) store signed `Ed25519` + derived `X25519` public keys (`30d` TTL), verified via `Ed25519` signatures within a 60s window (`SignedAuthMessages`).
  - Short-TTL 6-character pairing drops (`toku:pairing:<lookupHash>`) store client-encrypted invite payloads under a blind `SHA-256` lookup hash (`SET NX EX 300`, claimed and deleted atomically via `GETDEL`, rate-limited to `5/min` per IP).
  - Direct in-app encrypted invites (`toku:invites:<recipientHash>`) buffer up to `50` X25519-sealed envelopes per peer (`7d` TTL) with $O(1)$ `HDEL` acknowledgement.
- **$O(1)$ Surgical Eviction**: Receiving a `DELIVERY_ACK` evicts the message from Redis using `HDEL toku:offline:<recipientHash> "<roomToken>:<messageId>"` without scanning.
- **Redis Pub/Sub Fanout**: Servers publish untouched `Uint8Array` frames to `toku:channel:<roomToken>` for live fanout to connected peer servers.
- **In-Memory Registry**: Local WebSocket connections are tracked in an in-memory nested map (`Map<roomToken, Map<pubKeyHash, WSContext>>`) with lifecycle hooks in `apps/api/src/ws/registry.ts`.
- **WebSocket Adapter**: WebSockets use official `@hono/bun` exports (`upgradeWebSocket`, `websocket`) wired directly into `Bun.serve`.

### BullMQ Background Queue

- **Queue Name**: `toku-worker`.
- **Job Types**:
  - `TRACK_MESSAGE`: Asynchronously writes message metadata, ciphertext, and delivery receipt rows to PostgreSQL.
  - `MARK_DELIVERED`: Asynchronously marks delivery receipt timestamps in PostgreSQL.
  - `SEND_PUSH`: Dispatches opaque zero-plaintext Web Push notifications (`VAPID` via `web-push`) and prunes expired `404`/`410` device endpoints from `push_subscriptions`.
- **Retry & Resilience**: Configured with 3 attempts, exponential backoff, and 50% jitter (`delay: 1000`, `jitter: 0.5`, `removeOnComplete: true`, `removeOnFail: { count: 1000 }`).
- **Graceful Shutdown**: All queues and workers register cleanup handlers (`closeQueue()`) wired to `SIGINT` and `SIGTERM`.

---

## 6. Agent Rules of Engagement

When assisting or collaborating on this codebase, AI agents must adhere strictly to these principles:

1. **Pedagogical Collaboration ("Teach me everything so that I can write on my own")**:
   - Guide, teach, and explain mechanics step-by-step. Break problems into modular, manageable concepts.
   - Do not dump large pre-written blocks of code or complete tasks ahead of the developer unless explicitly requested.
2. **Mermaid Diagrams**:
   - Use Mermaid for workflows in repository architecture documentation when it improves clarity.
   - Do not add Mermaid to chat or generated artifacts unless the developer explicitly requests it; prefer Markdown lists or tables otherwise.
3. **Theme-Agnostic Terminology**:
   - Maintain professional, neutral terminology.
   - Strictly avoid fantasy, gaming, or RPG-themed terms (e.g., "campfire", "ember", "obsidian", "creature", "tamagotchi", "hatch", "flame"). Use accurate technical domain names (rooms, tokens, members, participants, messages, leases, relays).
4. **No AI Slop or Robotic Comments**:
   - Write clean, natural, production-grade code.
   - Avoid artificial comment banners (e.g., `// ==================`, `// --- STEP 1 ---`) and repetitive robotic prefixes.
5. **Markdown File Links**:
   - Every referenced file must be linked using markdown links with the `file://` scheme and use file basenames for link text (e.g. `[AGENTS.md](file:///Users/deep/Dev/toku/AGENTS.md)`).
6. **Separate Domain Documentation Maintenance**:
   - Maintain dedicated Markdown files rather than dumping every change into one monolithic file:
     - System design, trust boundary & plain-English study notes: [ARCHITECTURE.md](file:///Users/deep/Dev/toku/ARCHITECTURE.md)
     - Backend API, worker, PostgreSQL, Redis & binary protocol: [BACKEND.md](file:///Users/deep/Dev/toku/docs/BACKEND.md)
     - Frontend client libs, PWA, routing & landing modules: [FRONTEND.md](file:///Users/deep/Dev/toku/docs/FRONTEND.md)
     - Visual design system, CAD primitives & copy rules: [DESIGN.md](file:///Users/deep/Dev/toku/docs/DESIGN.md)
     - Installed agent skills directory: [SKILLS.md](file:///Users/deep/Dev/toku/docs/SKILLS.md)
   - Whenever code, UI rules, architecture, or installed skills change, update the matching specialized `.md` file alongside `AGENTS.md`.
7. **Branch-and-Merge Git Workflow**:
   - Never commit new feature or bugfix work directly onto `main`.
   - Always branch from `main` first (`git checkout -b feat/<task-name>`, `fix/<task-name>`, or `docs/<task-name>`), implement, test, and commit on that branch, then merge cleanly back into `main` (`git checkout main && git merge --no-ff <branch>`), push `main`, and remove the merged local branch.

---

## 7. Toku Web Design Rules

- **Stack**: React, Vite, Tailwind CSS v4 (`@tailwindcss/vite`), `shadcn/ui` (`base-nova` / Base UI + HugeIcons), CSS animations (`tw-animate-css` + custom keyframes in [index.css](file:///Users/deep/Dev/toku/apps/web/src/index.css)), `Inter`, and `IBM Plex Mono`.
- **Look**: Light-mode-only editorial / developer-tool CAD canvas (`gofunc.xyz`-inspired framed white canvas). No dark/ember theme, no colorful gradients, no glassmorphism, no heavy drop shadows.
- **Color**: Tailwind neutral/zinc monochrome scale. Page white (`#ffffff`), primary ink `#09090b` (`zinc-950`), secondary copy `zinc-500` / `zinc-600`, structural borders `0.5px` `zinc-300/50` and `1px` `zinc-200`, subtle surfaces (`zinc-50` / `zinc-100`). Action accent is `#2563eb` (`blue-600`) and `#3074fe` for selection frames/accents. Destructive red (`red-600`) is reserved strictly for irreversible actions (e.g., mutual `Purge`, room wipe). Primary CTA buttons use raised `blue-600` (`[--raise-bg:var(--color-blue-600)]`); secondary CTAs use tactile raised white outline (`t-raise-outline`).
- **Typography**:
  - **`Inter` (`font-sans`)**: All UI labels, headlines, body prose, chips, links, buttons, route/URL pills, and UI micro-labels. Never render lowercase prose or UI phrases in monospace.
  - **`IBM Plex Mono` (`font-mono font-medium tracking-tight` / `tracking-tighter`)**: Used for technical hashes, wire specs, telemetry, and routes (`font-medium` minimum with tight/tighter spacing; `tabular-nums` for timers).
  - **`Departure Mono` (`font-departure tracking-tight uppercase`)**: Used for wordmarks, uppercase section eyebrows, status badges (`@handle`), and compact pairing/safety codes.
- **Layout**: Centered framed column (`minmax(0, 48rem)` in [SiteLayout.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/SiteLayout.tsx)) flanked by `1.5rem` diagonal `10px` pinstripe gutters on `md+`, segmented horizontally by `0.5px` hairlines (`border-zinc-300/50`) with `9x9` `+` intersection markers ([GridCrosses.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/GridCrosses.tsx)).
- **Visual Language**:
  1. **Isometric CAD Mechanics** (`45deg / 30deg` projection in [iso-kit.ts](file:///Users/deep/Dev/toku/apps/web/src/components/iso/iso-kit.ts), `1px` crisp vector lines, subtle directional shading + single `blue-600` active highlights, `IntersectionObserver`-gated RAF or CSS loops).
  2. **`CornerFrame` (`xs | sm | md`, `solid | dashed`)**: Selection boxes with corner anchor squares in [corner-frame.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/ui/corner-frame.tsx), including Hero's mount-time cursor draw animation (`animate`).
  3. **Architectural Schematic Wells**: Sharp square corners (`rounded-none`), `12px` low-opacity dot grid, tiny `6x6` hollow corner outline squares (`CornerMarker`), and delicate `1px` geometric key-sigil identicons (`MiniIdenticon`).
  4. **Border Semantics**: Plain solid hairline borders denote verified/locked client state or exported artifacts; dashed hairline borders denote transient, unrevealed, open-seat, or sealed-relay states.
- **Motion**: Calm, chronologically sequenced animations (`~4s` to `5.2s` gentle loops) plus crisp `150ms` to `200ms` tactile interaction curves. **Never pause hero/card ambient animations on hover** (mobile touch traps hover state). Always disable ambient motion cleanly under `prefers-reduced-motion: reduce`.
- **Copy & Tone**: Brand domain is `trytoku.xyz`. Keep copy concise, direct, and grounded in relatable human examples (`Snigdha`, `Vutu`, `Deep`, `Manish`) rather than stiff placeholder phrases. **Never use em-dashes (`—`)** in UI copy or chat responses. Never write "unbreakable" or "military grade", and mark security claims with a `TODO` comment for manual verification.
- **Accessibility & Code**: Semantic HTML, visible focus rings, AA contrast, decorative SVGs `aria-hidden="true"`, keyboard-accessible interactive controls, TypeScript `strict: true` + `noUncheckedIndexedAccess: true`, small focused modules under `apps/web/src/components/`.

---

## 8. Product Scope, Features & Latest Decisions

This product is built end-to-end across frontend (`@toku/client`) and backend (`@toku/api`, `@toku/redis`, `@toku/db`, `@toku/worker`), delivering three zero-account private channels cleanly:

### Core Product Capabilities (v1 Scope)

1. **Browser-Local Keypair Identity (Zero Accounts)**
   - Client generates `Ed25519` / `X25519` keys locally in memory/browser; public key hashes via `SHA-256` to derive `pubKeyHash`.
   - **Deterministic Geometric Identicons**: Client-rendered SVG sigils seeded from `pubKeyHash` act as visual safety verification across DMs and rooms with zero server storage.
   - **Identity Salt Reroll & Presence**: Users can pick an ephemeral display handle or reroll local identity salt (`toku:identity:<hash>`) cleanly and surface live WebSocket presence status.

2. **Anonymous Public Inbox (`trytoku.xyz/ask/:handle`) & Shareable Question Cards** _(Flagship Loop)_
   - Handle owners register `handle -> publicKey` in Redis (`toku:handle:<name>`) without accounts.
   - Any visitor opens `trytoku.xyz/ask/:handle`, solves a quick client-side **Hashcash proof-of-work** challenge, encrypts their question locally to the recipient's public key (sealed-box construction), and submits cleanly.
   - Server verifies Hashcash PoW, enforces compound IP + handle sliding-window rate limits (`toku:rl`), supports recipient-side sender blocklists (`toku:blocked:<handle>`), and wipes payloads once fetched/acknowledged by the owner.
   - **Shareable Question Cards**: Inbox owners compose clean answers and export crisp light-monochrome PNG cards (`9:16` Instagram Story and `4:5` social formats) client-side via Canvas/SVG-to-PNG, backed by dynamic `og:image` link previews.

3. **1:1 Direct Messages (`dm_<token>`) & Ephemeral Mechanics**
   - Long-lived two-party encrypted sessions (`expires_at = NULL`, persistent Redis keys without forced expiry) built over the `0xaa` binary WebSocket relay (`X25519` key agreement + `AES-GCM`).
   - **Safety Identicons**: Peers compare deterministic geometric key sigils side-by-side (`MiniIdenticon`).
   - **Per-Message Burn Timers**: SVG `stroke-dashoffset` countdown ring + smooth CSS dissolve/height collapse when expired, wiping plaintext from RAM and ciphertext from server.
   - **Hold/Tap-to-Reveal & Window Blackout**: Confidential messages blur until pressed/tapped (mobile-friendly) alongside client blur/focus blackout guards.
   - **Mutual Instant Purge**: Either participant can wipe both screens and server state immediately via `DELETE /v1/api/rooms/:token`.

4. **Timed Group Rooms (`rm_<token>`)**
   - Multi-party rooms locked to non-extending fixed TTLs from `60s` up to `7d` (`15m`, `1h`, `24h`, `7d`; `MAX_ROOM_DURATION_SECONDS = 604800`) with optional passphrase gating (`PBKDF2`/`SHA-256` proof, `5 attempts/min` sliding rate limit).
   - Hard expiry termination via WebSocket close code `4410` and automatic Redis expiry + PostgreSQL `ON DELETE CASCADE` cleanup (`WHERE expires_at IS NOT NULL AND expires_at <= NOW()`).

### Core Product Build Queue (One-by-One Roadmap)

1. **[Implemented] Extended Room TTLs (up to 7d) & Long-Lived 1:1 DMs**: `006_long_lived_dms.sql` (`expires_at` nullable + `is_dm`), `604800s` room cap in `@toku/api`, Redis persistent `-1` TTL guard in `@toku/redis`, nullable expiry catch-up filter in `messageService.ts` and `cleanerProcessor.ts`.
2. **[Implemented] Seamless Cross-Device Sharing & Direct In-App Invites**:
   - **Zero-Knowledge `#fragment` & Native Share**: [share.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/share.ts) encodes secrets in URL `#fragment` (never sent to servers) and invokes Web Share API (`navigator.share`) or clipboard fallback.
   - **5-Min Single-Use Pairing Drops**: `@toku/crypto` ([envelope.ts](file:///Users/deep/Dev/toku/packages/crypto/src/envelope.ts)) generates 6-char codes, encrypts locally with HKDF + AES-GCM, and indexes drops under blind `lookupHash` (`POST /v1/api/invites/pairing`, atomic `GETDEL` claim at `POST /v1/api/invites/pairing/claim`, `5/min` rate limit).
   - **In-App Encrypted Invite Relay**: Identity directory (`POST / GET /v1/api/identities`) + signed `X25519` sealed-envelope queue (`POST / GET / DELETE /v1/api/invites/direct` in [invites.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/invites.ts)) let peers send room/DM invites directly inside `toku`.
3. **[Implemented] App-Wide Zero-Knowledge Web Push (`VAPID` + `@toku/worker`)**:
   - PostgreSQL `007_push_subscriptions.sql` stores device push endpoints bound strictly to signed `pubKeyHash` keys (no accounts/emails).
   - API endpoints `/v1/api/push/vapid-public-key`, `POST /v1/api/push/subscribe`, and `DELETE /v1/api/push/subscribe` verify Ed25519 signatures and dispatch `SEND_PUSH` BullMQ wakeups when offline room/DM messages or direct in-app invites arrive.
   - Worker processor [pushProcessor.ts](file:///Users/deep/Dev/toku/apps/worker/src/processors/pushProcessor.ts) sends strictly opaque `{ type, channelToken, ts }` wakeups via `web-push` and removes `404`/`410` endpoints automatically; frontend [sw.js](file:///Users/deep/Dev/toku/apps/web/public/sw.js), [manifest.webmanifest](file:///Users/deep/Dev/toku/apps/web/public/manifest.webmanifest), and [push.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/push.ts) support desktop, Android, and iOS PWA Add-to-Home-Screen onboarding.
4. **[Implemented] First-Time Discovery, Dashboard Continuity, Presence Green Dots & Ghost Mode**:
   - **Open Lobby & Quick 1:1 Match** ([lobby.ts](file:///Users/deep/Dev/toku/packages/redis/src/lobby.ts), [lobby.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/lobby.ts), [lobby.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/lobby.ts)): Visitors who know nobody on `toku` can browse active opt-in peers (`GET /v1/api/lobby`), trigger atomic 1:1 quick-matching (`POST /v1/api/lobby/match`), or join opt-in public rooms (`POST /v1/api/lobby/rooms`) without leaving `toku`.
   - **Local Zero-Knowledge Dashboard History** ([dashboard.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/dashboard.ts)): Recent DM peers and joined rooms persist strictly in browser storage keyed by `pubKeyHash` (`upsertDmPeerHistory`, `upsertSavedRoomHistory`) and reopen long-lived DMs or seal fresh invites via `reopenOrStartDmWithPeer`.
   - **Global Presence Leases & Ghost Mode** ([presence.ts](file:///Users/deep/Dev/toku/packages/redis/src/presence.ts), [presence.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/presence.ts), [presence.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/presence.ts)): Signed `PUT/DELETE /v1/api/presence/heartbeat` + batched `POST /v1/api/presence/query` power Dashboard green dots for peers and rooms, while `PRESENCE_PING` (`0x06`) optional ghost flag and `?ghost=1` let users switch Ghost Mode live across DMs, Rooms, and Dashboard without disconnecting.
5. **[Implemented] Account-Free `/ask/:handle` Submission + Signed `@handle` Lookup + Anonymous Push Replies**:
   - **Unique Signed `@handle` Directory** ([inbox.ts](file:///Users/deep/Dev/toku/packages/redis/src/inbox.ts), [handles.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/handles.ts)): Atomic Lua claim/rename/release (`toku:handle:<handle>` + `toku:identity-handle:<pubKeyHash>`, 30d TTL) binds unique ASCII `@handle` names to `Ed25519` + `X25519` public keys for `/ask/:handle` and `@handle` DM lookup without accounts.
   - **Hashcash PoW + Sealed Submissions + Blocklists** ([hashcash.ts](file:///Users/deep/Dev/toku/packages/crypto/src/hashcash.ts), [inbox.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/inbox.ts)): `GET /v1/api/inbox/:handle/challenge` issues single-use `GETDEL` Hashcash challenges (`16`-bit PoW bound to `challengeId`, `handle`, and `ciphertextHex`); `POST /questions` verifies compound IP + handle rate limits, per-handle salted `senderTag` blocklists (`toku:blocked:<handle>`), atomic `?sweep=1` read/ack, and `INBOX_MESSAGE` Web Push wakeups.
   - **Anonymous Push Replies & `/ask/:handle` Route** ([AskPage.tsx](file:///Users/deep/Dev/toku/apps/web/src/pages/AskPage.tsx), [inbox.ts](file:///Users/deep/Dev/toku/apps/web/src/lib/inbox.ts)): Visitors silently generate throwaway `replyKeypair` keys inside sealed questions, opt into `INBOX_REPLY` Web Push (or copy `/ask/:handle#rk=<privHex>` receipt links), and decrypt `24h` reply dead-drops (`toku:inbox-reply:<replyPubKeyHash>`).

### Web Frontend (`apps/web`) Wireframe & App Routes

- **Landing Page (`/`)**: All 8 bands implemented inside [HomePage.tsx](file:///Users/deep/Dev/toku/apps/web/src/pages/HomePage.tsx) with a fixed bottom [progressive-blur.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/ui/progressive-blur.tsx) viewport overlay (`88px`, stays visible through full-page scroll):
  - `[0]` Navbar ([Navbar.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/Navbar.tsx) + [TokuLogo.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/layout/TokuLogo.tsx)): implemented.
  - `[1]` Hero ([Hero.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/hero/Hero.tsx) + [CipherLock.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/hero/cipher-lock/CipherLock.tsx) + animated `CornerFrame`): implemented. **Do not modify `CipherLock` SVG/isometric geometry.**
  - `[2]` Three Channels Overview ([ChannelModes.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/ChannelModes.tsx) + [Schematics.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/channel-modes/Schematics.tsx)): implemented with plain copy, interactive DM reveal, and `15m / 1h / 24h / 7d` TTL switcher.
  - `[3]` Spotlight A: Anonymous Inbox + Live Shareable Question Card Builder ([InboxSpotlight.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/InboxSpotlight.tsx)): implemented (`9:16` vs `4:5`, Hashcash PoW send simulation, Receipt & Minimal card themes).
  - `[4]` Spotlight B: 1:1 DMs, Identicons, Burn Timers & Mutual Purge ([DirectMessagesSpotlight.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/DirectMessagesSpotlight.tsx)): implemented.
  - `[5]` How It Works ([HowItWorks.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/HowItWorks.tsx) with 3 isometric CAD rigs): implemented.
  - `[6]` `0xaa` Binary Wire Inspector & Zero-Knowledge Trust Boundary ([WireInspector.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/WireInspector.tsx) + [smooth-tab.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/kokonutui/smooth-tab.tsx)): implemented.
  - `[7]` Closing CTA & Minimal Footer ([ClosingFooter.tsx](file:///Users/deep/Dev/toku/apps/web/src/components/sections/ClosingFooter.tsx) with single-cursor `trace` `CornerFrame` on `trytoku.xyz` and `deepcfr` signature): implemented.
- **Product Routes (in `apps/web`)**:
  - `/dashboard`, `/lobby`, & `/match`: Wired in [DashboardPage.tsx](file:///Users/deep/Dev/toku/apps/web/src/pages/DashboardPage.tsx) (`Chats & Rooms`, 2-way `Open Lobby` & Random 1:1 Match auto-entering `/dm/:token?match=1`, `Inbox & Handle` with PNG Question Card export, Ghost Mode, Web Push, and Session Launcher modal).
  - `/room/:token` & `/dm/:token`: Wired in [ChannelPage.tsx](file:///Users/deep/Dev/toku/apps/web/src/pages/ChannelPage.tsx) with real-time `0xaa` binary WebSockets, hybrid `X25519` + `AES-GCM` encryption, `#fragment` / passphrase unlock, `KeyIdenticon` safety verification, live Ghost Mode, burn rings with dither dissolve + server purge, hold/tap-to-reveal whispers, Blackout Guard, mutual `[Purge]`, and 1-click `[Next]` stranger skip/rematch (`?match=1`).
  - `/ask/:handle`: Wired in [AskPage.tsx](file:///Users/deep/Dev/toku/apps/web/src/pages/AskPage.tsx) for account-free Hashcash submissions, 1-tap throwaway `replyPubKey` Web Push, `#rk=` receipt links, and encrypted reply decryption.
- **Iteration Workflow Preference**: Skip re-running full `format`, `lint`, and `check-types` commands after every small edit (`lint-staged` enforces formatting and ESLint on commit); run targeted checks when finishing a feature or debugging.
