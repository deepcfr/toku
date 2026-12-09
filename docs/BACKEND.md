# Toku Backend Architecture (`BACKEND.md`)

Detailed reference for `@toku/api`, `@toku/worker`, `@toku/crypto`, `@toku/protocol`, `@toku/redis`, and `@toku/db`.

---

## 1. Shared Core Packages

- **`@toku/crypto` ([packages/crypto](file:///Users/deep/Dev/toku/packages/crypto)):** WebCrypto `AES-256-GCM` AEAD, `Ed25519` signing, derived `X25519` key agreement (`sealForIdentity`, `openForIdentity`), `HKDF`, `SHA-256`, 6-char blind pairing wrapping (`sealPairingPayload`, `openPairingPayload`), WebCrypto Hashcash PoW ([hashcash.ts](file:///Users/deep/Dev/toku/packages/crypto/src/hashcash.ts)), and canonical `SignedAuthMessages`.
- **`@toku/protocol` ([packages/protocol](file:///Users/deep/Dev/toku/packages/protocol)):** Zero-JSON raw binary WebSocket frames prefixed with magic byte `0xaa` (`PROTOCOL_MAGIC_BYTE`), parsed strictly via `FrameReader` / `DataView`.
  - Opcodes: `0x01 JOIN_ROOM`, `0x02 LEAVE_ROOM`, `0x03 CHAT_MESSAGE`, `0x04 KEY_EXCHANGE`, `0x05 DELIVERY_ACK`, `0x06 PRESENCE_PING` (supports optional trailing 1-byte `ghost` flag), `0x07 ROOM_STATE`, `0x08 ERROR`.
- **`@toku/db` ([packages/db](file:///Users/deep/Dev/toku/packages/db)):** PostgreSQL via `postgres.js` (`camelCase` auto-transform disabled; pure `snake_case` columns; message ID column is always `message_id`).
  - Migrations `000`–`008`: `001_rooms` (`006_long_lived_dms` adds nullable `expires_at` + `is_dm`), `002_room_messages` (`008_burn_messages` adds `burn_after_read`), `003_delivery_receipts` (`idx_delivery_pending_recipient`), `004_security_incident_log`, `005_active_bans`, `007_push_subscriptions`.
- **`@toku/redis` ([packages/redis](file:///Users/deep/Dev/toku/packages/redis)):**
  - `rooms.ts`: Atomic room hashes/sets/keyrings (`60s` to `604800s` for `rm_`; persistent `-1` TTL for `dm_`). Never resets/extends bounded room TTL on join/leave.
  - `presence.ts`: Room leases (`toku:presence:<room>:<hash>`, 20s TTL) & global leases (`toku:user-presence:<hash>`, 20s TTL) distinguishing `"1"` (visible green dot) vs `"ghost"` (live socket without visibility).
  - `offline-queue.ts`: `toku:offline:<hash>` hash with 10-min sliding TTL and $O(1)$ `HDEL` eviction on `DELIVERY_ACK`.
  - `invites.ts`: `toku:identity:<hash>` (30d), single-use `toku:pairing:<lookupHash>` (5m `GETDEL`), `toku:invites:<hash>` (7d, max 50).
  - `lobby.ts`: Discoverable peers (`toku:lobby:peers`, 25s TTL), atomic 1:1 matchmaking (`toku:lobby:match`, 30s TTL), opt-in public rooms (`toku:lobby:rooms`, synced to room TTL).
  - `rate-limit.ts`: Lua sliding-window counters across all HTTP/WS endpoints.

---

## 2. REST & WebSocket API (`@toku/api`)

Mounted under `/v1/api` in [app.ts](file:///Users/deep/Dev/toku/apps/api/src/app.ts):

- **`/rooms` ([rooms.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/rooms.ts) & [ws/index.ts](file:///Users/deep/Dev/toku/apps/api/src/ws/index.ts)):**
  - `POST /` (`60s`–`7d` rooms or `isDm: true` persistent 1:1 DMs), `GET /:token`, `POST /:token/verify`, signed `POST /:token/join` (atomic Lua capacity/idempotent keyring join returning peer `xPubHex` keys), signed `GET /:token/keys`, signed `POST /:token/leave`, signed `DELETE /:token/messages/:msgId` (explicit burn delete), and `DELETE /:token` (creator or DM counterparty purge broadcasting `ROOM_PURGED_CONTROL` `4410` close across live sockets + unlisting public lobby entry).
  - WebSocket `GET /:token/ws?pubKeyHash=...&ghost=1`: verifies bans (`active_bans`), membership (`isRoomMember`), initializes visible or ghost lease, runs Redis Pub/Sub fanout (`toku:channel:<token>`), and handles live `PRESENCE_PING` ghost toggles.
- **`/identities` & `/invites` ([identities.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/identities.ts), [invites.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/invites.ts)):**
  - Ed25519-signed key registration (60s replay window via shared [signedAuth.ts](file:///Users/deep/Dev/toku/apps/api/src/lib/signedAuth.ts)), single-use pairing drops, and encrypted direct invites (`dispatchPushWake` on enqueue).
- **`/push` ([push.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/push.ts)):**
  - `GET /vapid-public-key`, signed `POST /subscribe` and `DELETE /subscribe` backed by PostgreSQL `push_subscriptions`.
- **`/presence` ([presence.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/presence.ts)):**
  - Signed `PUT / DELETE /heartbeat` for Dashboard active leases & Ghost Mode; batched `POST /query` returning non-ghost green-dot status for peer hashes & active room counts.
- **`/lobby` ([lobby.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/lobby.ts)):**
  - `GET /` (active discoverable peers & open rooms), signed `PUT /presence`, signed `POST / DELETE /match` (1:1 random match with optional `topic`), signed `POST / DELETE /rooms`.
- **`/handles` & `/inbox` ([handles.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/handles.ts), [inbox.ts](file:///Users/deep/Dev/toku/apps/api/src/routes/inbox.ts)):**
  - Atomic signed `@handle` claim/rename/lookup/release (`PUT /`, `GET /:handle`, `GET /by-identity/:pubKeyHash`, `DELETE /:handle`) in [inbox.ts](file:///Users/deep/Dev/toku/packages/redis/src/inbox.ts).
  - Account-free `GET /:handle/challenge` + `POST /:handle/questions` (single-use Hashcash PoW, compound IP + handle rate limits, per-handle salted `senderTag` blocklist, `INBOX_MESSAGE` wake), signed owner read/sweep/ack/block, `POST /:handle/reply` (`24h` sealed dead-drop + `INBOX_REPLY` wake), and signed throwaway-key `GET/POST /replies/:replyPubKeyHash`.

---

## 3. Background Worker (`@toku/worker`)

BullMQ queue `toku-worker` (3 attempts, exponential backoff + jitter, graceful `SIGINT`/`SIGTERM` shutdown via `closeQueue()`):

- `TRACK_MESSAGE`: Writes encrypted payload (`ciphertext`, `iv`, `burn_after_read`) + `PENDING` receipts to PostgreSQL.
- `MARK_DELIVERED`: Updates `delivered_at` receipt timestamps and automatically deletes `burn_after_read = TRUE` rows from `room_messages` once zero `PENDING` receipts remain.
- `LOG_INCIDENT`: Logs malformed frames / rate breaches and escalates repeat offenders to `active_bans`.
- `SEND_PUSH` ([pushProcessor.ts](file:///Users/deep/Dev/toku/apps/worker/src/processors/pushProcessor.ts)): Sends strictly opaque `{ type, channelToken, ts }` VAPID wakeups via `web-push` and prunes `404`/`410` expired endpoints automatically.

---

## 4. Implemented Step 5 Milestone

- Account-free `/ask/:handle` submissions (`Hashcash` PoW verification in [hashcash.ts](file:///Users/deep/Dev/toku/packages/crypto/src/hashcash.ts), compound IP + handle rate limits, per-handle salted `senderTag` blocklists, auto-sweep on owner read), signed unique `@handle` lookup (supporting both `/ask/:handle` and `@handle` DM lookup), and short-TTL encrypted reply dead-drops triggering anonymous `INBOX_REPLY` VAPID wakeups.
