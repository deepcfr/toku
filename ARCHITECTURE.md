# Master System Architecture Specification: E2EE Real-Time Messaging Engine

> Specialized subsystem documentation: [BACKEND.md](file:///Users/deep/Dev/toku/docs/BACKEND.md) · [FRONTEND.md](file:///Users/deep/Dev/toku/docs/FRONTEND.md) · [DESIGN.md](file:///Users/deep/Dev/toku/docs/DESIGN.md) · [SKILLS.md](file:///Users/deep/Dev/toku/docs/SKILLS.md) · [AGENTS.md](file:///Users/deep/Dev/toku/AGENTS.md)

## 1. Core Design Philosophy & Constraints

- **Identity Model**: There are no usernames or emails. Every user is identified strictly by their cryptographic `pubKeyHash` (`recipientHash` / `identityHash`).
- **End-to-End Encryption (E2EE)**: The server and database never see plaintext messages or private keys. The backend strictly routes and stores encrypted binary payloads (ciphertext with appended AES-GCM auth tag + 12-byte `iv`).
- **Custom Binary Wire Protocol**: All WebSocket traffic uses raw `Uint8Array` frames parsed via `DataView` with strict bounds checking. No JSON is ever sent over client WebSockets.
- **Channel Lifecycles (Rooms vs. 1:1 DMs)**: Timed group rooms (`rm_`) have strict, non-extending lifespans from 60 seconds up to 7 days (`15m`, `1h`, `24h`, `7d`). Activity inside a room never extends its expiration deadline. 1:1 Direct Messages (`dm_`) are long-lived (`expires_at IS NULL`, no Redis expiration) until cleared via mutual Purge, while per-message burn timers self-destruct locally and purge ciphertext.

---

## 2. The Four Architectural Layers

### Layer A: The Wire & Protocol Layer (`Uint8Array`)

- **Outbound Chat (`CHAT_MESSAGE`)**: Client encrypts text on-device, assigns a sequential 2-byte `msgId` (`Uint16`), and encodes `roomToken`, `from` (`pubKeyHash`), `msgId`, `timestamp` (`BigInt`), `iv`, and `ciphertext` into a `Uint8Array`.
- **Delivery Acknowledgment (`DELIVERY_ACK`)**: When a recipient's device receives and processes a message, it immediately replies with a lightweight binary frame containing `roomToken`, `from` (the recipient's `pubKeyHash`), and `msgId`.
- **Node-Redis Binary Boundary**: `node-redis` types restrict arguments to `Buffer | string`. All store functions accept standard web `Uint8Array` externally and wrap them via zero-copy `Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength)` internally. Subscriptions use `returnBuffers: true` to prevent UTF-8 string mangling.

### Layer B: The Real-Time WebSocket Servers (`apps/api`)

Stateless horizontally scaled WebSocket nodes.

1. **Connection Gate (Inline DB Read)**: On socket upgrade, the server runs an inline query against PostgreSQL `active_bans` (`WHERE identity_hash = $1 AND expires_at > NOW()`). Banned identities are rejected immediately.
2. **Ingress Validation Gate**: When a `CHAT_MESSAGE` arrives, Server 1 decodes the header (`roomToken`, `from`, `msgId`) and checks `SISMEMBER toku:room:<roomToken>:members <from>`. Unauthorized senders are dropped immediately.
3. **Recipient Arbitration (Online vs. Offline)**:
   - Server 1 fetches all room members via `SMEMBERS toku:room:<roomToken>:members` and filters out the sender.
   - For each recipient, Server 1 checks `EXISTS toku:presence:<roomToken>:<recipientHash>`.
   - **If Online (Lease exists)**: Do nothing for the offline queue; rely on the live Pub/Sub broadcast.
   - **If Offline (No lease)**: Enqueue the raw `Uint8Array` frame into the recipient's Redis Hash cache (`toku:offline:<recipientHash>`).
4. **Database Offloading**: Server 1 pushes a `TRACK_MESSAGE` job onto the BullMQ / Redis worker queue (`toku:worker:queue`) so the event loop never blocks on disk writes.
5. **Live Fan-Out (Redis Pub/Sub)**: Server 1 publishes the untouched original `Uint8Array` bytes to `toku:channel:<roomToken>`. Subscribed servers (e.g., Server 2) receive the raw buffer without decoding it and flush it straight down matching local WebSockets.
6. **ACK Handling**: When Server 2 receives a `DELIVERY_ACK` frame from a client:
   - It executes an $O(1)$ surgical eviction on Redis: `HDEL toku:offline:<recipientHash> "<roomToken>:<msgId>"`.
   - It pushes a `MARK_DELIVERED` job to the BullMQ worker queue.

### Layer C: The Redis Cache & Transit Layer (`packages/redis`)

- `toku:room:<roomToken>` (**Hash**): Stores `created_at`, `member_count`, `password_hash`, and `lifetime_seconds`.
- `toku:room:<roomToken>:members` (**Set**): Authoritative roster of active `pubKeyHash` members.
- `toku:room:<roomToken>:keys` (**Hash**): Maps `pubKeyHash` $\rightarrow$ raw public key bytes for pairwise encryption.
  - **Critical TTL Invariant**: For timed group rooms, all three keys are created together in a `MULTI`/`EXEC` block with `durationSeconds` (up to `604800s` = 7 days). For long-lived 1:1 DMs (`is_dm = "1"`, `lifetime_seconds = "0"`), Redis omits `EXPIRE` (`ttl === -1`). On `addMember` or `removeMember`, the server checks `const remainingTtl = await redis.ttl(roomKey)`: rejects `-2` (missing) or `0`, allows `-1` (persistent DM) without setting expiry, and restamps positive TTLs so room lifespans never extend.
- `toku:presence:<roomToken>:<pubKeyHash>` (**String**): Short-lived heartbeat lease (`"1"`). Disappears automatically if the socket drops.
- `toku:offline:<pubKeyHash>` (**Hash**): Short-term offline inbox (10-minute sliding TTL: `EXPIRE 600`).
  - **Field**: `"<roomToken>:<msgId>"`
  - **Value**: Raw `Uint8Array` frame bytes.
  - **Why Hash over List**: Eliminates $O(N)$ list scanning (`LREM`) and removes the need for servers to cache raw binary packets in RAM to match incoming ACKs. Eviction is $O(1)$ via `HDEL` using only string metadata.
  - **Crash-Safe Catch-Up**: On reconnect, `fetchBackLog` reads values via `HVALS` (`returnBuffers: true`) without deleting them. Deletion happens strictly when the client returns a `DELIVERY_ACK`.

### Layer D: The Asynchronous Worker & PostgreSQL Vault (`apps/worker` & `packages/db`)

- **Background Worker (BullMQ)**: Consumes jobs from `toku:worker:queue` to isolate slow relational disk writes from live WebSockets.
  - `TRACK_MESSAGE`: Inserts encrypted payload into `room_messages` and inserts `PENDING` rows into `delivery_receipts` for all recipients.
  - `MARK_DELIVERED`: Updates `delivery_receipts` row to `status = 'DELIVERED'` and sets `delivered_at = NOW()`.
  - `LOG_INCIDENT`: Asynchronously writes rate-limit or malformed frame violations to `security_incident_log`.
  - `Scheduled Cron Sweep`: Runs periodically (e.g., hourly) executing `DELETE FROM rooms WHERE expires_at IS NOT NULL AND expires_at <= NOW()`.
- **Tier-2 Reconnect Fallback (Postgres Read)**: If a user stays offline longer than the 10-minute Redis TTL, the Redis Hash expires. When they reconnect, the server queries PostgreSQL using a partial index (`WHERE status = 'PENDING'`) joined with `room_messages` (filtering `WHERE r.expires_at IS NULL OR r.expires_at > NOW()`), re-packs the ciphertext and iv into binary frames, and flushes them down the socket.

---

## 3. PostgreSQL Database Schema (`packages/db/src/migrations`)

```sql
-- Enums (Idempotent)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'delivery_status') THEN
    CREATE TYPE delivery_status AS ENUM('PENDING', 'DELIVERED', 'EXPIRED', 'FAILED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'incident_label') THEN
    CREATE TYPE incident_label AS ENUM('RATE_LIMIT_REDIS', 'MALFORMED_FRAME', 'ROOM_SPAM');
  END IF;
END $$;

-- 001 & 006: Master Room Lifecycle & Long-Lived 1:1 DMs
CREATE TABLE IF NOT EXISTS rooms (
  token TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  is_dm BOOLEAN NOT NULL DEFAULT FALSE
);

-- 002: Encrypted Payload Vault
CREATE TABLE IF NOT EXISTS room_messages (
  room_token TEXT NOT NULL REFERENCES rooms (token) ON DELETE CASCADE,
  message_id INT NOT NULL,
  ciphertext BYTEA NOT NULL, -- AES-GCM ciphertext with appended auth tag
  iv BYTEA NOT NULL, -- 12-byte initialization vector
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_token, message_id)
);

-- 003: Delivery Status Logbook
CREATE TABLE IF NOT EXISTS delivery_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_token TEXT NOT NULL REFERENCES rooms (token) ON DELETE CASCADE,
  recipient_hash TEXT NOT NULL,
  message_id INT NOT NULL,
  status delivery_status NOT NULL DEFAULT 'PENDING',
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ,
  FOREIGN KEY (room_token, message_id) REFERENCES room_messages (room_token, message_id) ON DELETE CASCADE,
  CONSTRAINT unique_room_msg_recipient UNIQUE (room_token, message_id, recipient_hash)
);

CREATE INDEX IF NOT EXISTS idx_delivery_pending_recipient ON delivery_receipts (recipient_hash)
WHERE
  status = 'PENDING';

-- 004: Security Audit Log
CREATE TABLE IF NOT EXISTS security_incident_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identity_hash TEXT NOT NULL,
  incident_type incident_label NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  room_token TEXT REFERENCES rooms (token) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_security_identity_time ON security_incident_log (identity_hash, occurred_at DESC);

-- 005: Inline Ban Gatekeeper
CREATE TABLE IF NOT EXISTS active_bans (
  identity_hash TEXT PRIMARY KEY,
  reason TEXT,
  banned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_active_bans_expiry ON active_bans (expires_at);

-- 007: Zero-Knowledge Web Push Device Subscriptions
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pub_key_hash TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_pub_key_hash ON push_subscriptions (pub_key_hash);
```

---

## 4. Key Architectural Invariants

1. **Never delete from `toku:offline:<pubKeyHash>` during `fetchBackLog`**: Only delete via `HDEL` upon receiving a `DELIVERY_ACK` frame.
2. **Never use `LPUSH` or Redis Lists for the offline queue**: Keep it strictly as a Redis Hash keyed by `"<roomToken>:<msgId>"` bounded by the 600s TTL.
3. **Never extend room TTLs on activity**: Always query `redis.ttl(roomKey)` before updating sub-keys (`membersKey`, `keyringKey`) so all keys expire at the exact same timestamp.
4. **Never await Postgres writes inside WebSocket message handlers**: Only `active_bans` checks (on connect) and unread catch-up reads (on reconnect) run inline; all mutations go through BullMQ / background tasks.
5. **Rely on `ON DELETE CASCADE` for room cleanup**: Expired timed rooms are filtered out in SQL queries via `(expires_at IS NULL OR expires_at > NOW())` and purged lazily by a cron job deleting `WHERE expires_at IS NOT NULL AND expires_at <= NOW()`, preserving long-lived 1:1 DMs (`expires_at IS NULL`) until mutual Purge.

---

## 5. End-to-End Message Delivery Lifecycle (Step-by-Step)

### Message Delivery Flowchart

```mermaid
flowchart TD
  Sender["Sender encrypts message"] --> Gateway["WebSocket gateway"]
  Gateway --> Member{"Valid room member?"}
  Member -->|"No"| Drop["Drop frame"]
  Member -->|"Yes"| Queue["TRACK_MESSAGE job"]
  Queue --> Worker["BullMQ worker"]
  Worker --> DB[("PostgreSQL")]
  Gateway --> Presence{"Recipient online?"}
  Presence -->|"Yes"| PubSub[("Redis Pub/Sub")]
  PubSub --> Recipient["Deliver ciphertext"]
  Presence -->|"No"| Offline[("Redis offline hash")]
  Recipient --> ACK["DELIVERY_ACK"]
  Offline -->|"On reconnect"| Recipient
  Offline -. "Expires after 10 min" .-> Fallback["Query pending receipts"]
  Fallback --> DB
  Fallback --> Recipient
  ACK --> Evict["Evict offline frame"]
  ACK --> Delivered["MARK_DELIVERED job"]
  Evict --> Delivered
  Delivered --> Worker
```

Tracing a single message packet millisecond-by-millisecond from Client A to Client B (online) and Client C (offline):

### Stage 1: On-Device Encryption & Binary Framing (Client A)

- **What happens**: Client A types a message, encrypts it locally using the room's shared cryptographic state, and wraps it into a raw `Uint8Array` frame.
- **The Data Structure**: A custom flat binary buffer (`Uint8Array`) constructed via `DataView` — never JSON:
  - Byte 0: Magic byte (`0xaa`) for instant garbage filtering.
  - Byte 1: Message Type (`CHAT_MESSAGE` = `0x03`).
  - Headers: `roomToken`, sender's `pubKeyHash` (`from`), sequential 2-byte `msgId` (`Uint16`), and 8-byte `timestamp` (`BigInt`).
  - Crypto Payload: 12-byte random `iv` + `ciphertext` (with 16-byte AES-GCM auth tag natively appended at the end).
- **Design Rationale**: Eliminates text overhead, removes base64 encoding bloat (+33%), enables instant bounds checking, and allows zero-copy byte routing.

### Stage 2: Ingress Validation & State Lookup (Server 1)

- **What happens**: Server 1 receives the `Uint8Array` over Client A's WebSocket.
- **The Decoding Rule**: Server 1 runs `decodeChat()` only to inspect routing headers (`roomToken`, `from`, `msgId`). It never touches or decrypts the ciphertext or `iv`.
- **The Gatekeeper Check**: Server 1 executes `SISMEMBER toku:room:<roomToken>:members <from>`.
  - Data Structure: Redis Set (`toku:room:<roomToken>:members`).
  - Time Complexity: $O(1)$ constant-time lookup. If `SISMEMBER` returns 0, Server 1 drops the packet immediately and logs a security violation.

### Stage 3: Recipient Arbitration & Presence Checking (Server 1)

- **Fetching the Roster**: Server 1 runs `SMEMBERS toku:room:<roomToken>:members` and filters out Client A (`from`). Recipients: Client B and Client C.
- **Checking Connectivity**: Server 1 checks the presence lease for each recipient via `EXISTS toku:presence:<roomToken>:<recipientHash>`.
  - Data Structure: Redis String (`"1"`) with short 20s TTL lease.
  - Purpose: Cross-cluster discovery without querying local server RAM.

### Stage 4: The Three-Way Fork (Durable Log, Offline Cache, Live Fan-Out)

Server 1 splits execution into three parallel paths:

#### Path 1: Asynchronous Durable Persistence (For Everyone)

- Server 1 pushes a `TRACK_MESSAGE` job to BullMQ (`toku-worker`) via `workerQueue.add()` (BullMQ manages its own internal Redis streams/sets and does not use raw `LPUSH`).
- Takes `< 0.5ms` in Redis, offloading slow PostgreSQL disk I/O (`2ms–50ms`) from the live WebSocket event loop.
- The worker executes:
  1. Inserts binary `ciphertext` and `iv` into `room_messages` as native `BYTEA` columns with composite primary key `(room_token, message_id)`.
  2. Inserts `delivery_receipts` rows for both Client B and Client C with `status = 'PENDING'`.

#### Path 2: Short-Term Offline Cache (Only for Offline Client C)

- `EXISTS toku:presence:<roomToken>:C` returned 0. Client C is offline.
- Server 1 writes the raw `Uint8Array` frame into `toku:offline:<C_pubKeyHash>` with 600s sliding TTL:
  - Field: `"<roomToken>:<msgId>"` (e.g. `"rm_abc:42"`)
  - Value: Raw `Uint8Array` bytes wrapped via `Buffer.from(...)`.
- $O(1)$ `HDEL` eviction on receipt of ACK without scanning lists.

#### Path 3: Live Cluster Fan-Out (For Online Client B)

- Server 1 publishes the untouched `Uint8Array` bytes to `toku:channel:<roomToken>` via Redis Pub/Sub (`returnBuffers: true`).
- Server 2 is subscribed to `toku:channel:<roomToken>`. It receives the raw buffer, checks its local registry for Client B's socket, and flushes bytes directly down the WebSocket.
- **Race Condition Guard**: If Client B's socket disconnected 2ms before Server 2 delivered, Server 2 detects missing local socket and calls `offlineQueue.enqueue(...)`. Zero dropped messages.

### Stage 5: The Acknowledgment Loop (Crash-Safe Eviction)

- Client B receives frame, decrypts, and replies with `DELIVERY_ACK` binary packet (`roomToken`, `from: B`, `msgId: 42`).
- Server 2:
  1. If B was online: skips Redis offline eviction, pushes `MARK_DELIVERED` to BullMQ.
  2. If B was catching up: executes `HDEL toku:offline:B "rm_abc:42"` and pushes `MARK_DELIVERED` to BullMQ.
- Worker finalizes:
  ```sql
  UPDATE delivery_receipts
  SET
    status = 'DELIVERED',
    delivered_at = NOW()
  WHERE
    room_token = $1
    AND message_id = $2
    AND recipient_hash = $3;
  ```

### Stage 6: Dual-Source Reconnect Catch-Up (Client C Returns)

#### Scenario A: Reconnects within 10 minutes (Fast RAM Tier)

1. Server checks `toku:offline:C` via `HVALS` (`returnBuffers: true`).
2. Raw frames exist in Redis RAM. Server flushes them down Client C's WebSocket without deleting them.
3. Client C processes frames and replies with `DELIVERY_ACK` $\rightarrow$ Server executes `HDEL` and queues `MARK_DELIVERED`.

#### Scenario B: Reconnects after 10 minutes (Durable Disk Tier)

1. 10-minute Redis Hash has expired.
2. Server queries PostgreSQL:
   ```sql
   SELECT
     m.room_token,
     m.message_id,
     m.ciphertext,
     m.iv,
     m.created_at
   FROM
     delivery_receipts dr
     JOIN room_messages m ON m.room_token = dr.room_token
     AND m.message_id = dr.message_id
     JOIN rooms r ON r.token = dr.room_token
   WHERE
     dr.recipient_hash = $1
     AND dr.status = 'PENDING'
     AND (
       r.expires_at IS NULL
       OR r.expires_at > NOW()
     )
   ORDER BY
     m.message_id ASC;
   ```
3. Partial index `idx_delivery_pending_recipient` enables microsecond lookup.
4. Server repacks `BYTEA` data into binary `CHAT_MESSAGE` frames, dispatches to Client C $\rightarrow$ Client C ACKs $\rightarrow$ BullMQ marks `DELIVERED`.

### Stage 7: Lifecycle Termination & Automated Cleanup

- **Redis Cleanup**: When a room is created, all keys receive `durationSeconds`. On join/leave, `redis.ttl(roomKey)` restamps all sub-keys with remaining time.
- **Postgres Cleanup**: Periodic cron runs `DELETE FROM rooms WHERE expires_at < NOW()`. Cascades automatically via `ON DELETE CASCADE` to delete `room_messages` and `delivery_receipts`.

---

## 6. Background Worker Job Specification (`apps/worker`)

All asynchronous database mutations and periodic maintenance tasks are offloaded to **`apps/worker`** via BullMQ on Redis queue `toku-worker`. This guarantees that the WebSocket gateway never waits on PostgreSQL disk I/O.

### 6.1 Queue Configuration & Resilience Strategy (`apps/api/src/queue.ts`)

The BullMQ producer queue (`toku-worker`) is configured with production-grade reliability parameters:

- **`attempts: 3`**: Automatic retries if PostgreSQL encounters a momentary timeout, connection pool saturation, or query deadlock.
- **`backoff: { type: 'exponential', delay: 1000, jitter: 0.5 }`**: Eliminates the "lockstep march" / thundering herd problem by scattering retry wakeups randomly across a $\pm 50\%$ time window when PostgreSQL recovers.
- **`removeOnComplete: true`**: Crucial for high-throughput chat; purges finished jobs immediately from Redis RAM to prevent memory leaks and out-of-memory (OOM) crashes.
- **`removeOnFail: { count: 1000 }`**: Caps retained error logs to the last 1,000 jobs so failed executions can be debugged without leaking memory indefinitely.

### 6.2 Worker Job Catalog (Master Table)

| Job Name                     | Type  | Trigger / Schedule                                                     | Queue / Target            | Primary Database Action & Invariant                                                                                                                                                | Target Tables                                  |
| :--------------------------- | :---- | :--------------------------------------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------- |
| **`TRACK_MESSAGE`**          | Event | `CHAT_MESSAGE` binary frame received & validated                       | `toku-worker`             | Atomically inserts ciphertext + IV into `room_messages`, then creates `PENDING` rows in `delivery_receipts` for all room recipients.                                               | `room_messages`, `delivery_receipts`           |
| **`MARK_DELIVERED`**         | Event | `DELIVERY_ACK` binary frame received from recipient                    | `toku-worker`             | Updates receipt `status = 'DELIVERED'` and sets `delivered_at = NOW()`. If burn-after-read is enabled and all recipients ACKed, purges message from `room_messages`.               | `delivery_receipts`, `room_messages`           |
| **`LOG_INCIDENT`**           | Event | Malformed frame, invalid magic byte, room spam, or rate limit exceeded | `toku-worker`             | Writes incident record to `security_incident_log`. If identity exceeds threshold ($\ge 5$ violations in 10m), auto-creates temporary ban in `active_bans` and sets Redis edge key. | `security_incident_log`, `active_bans`         |
| **`SEND_PUSH`**              | Event | Offline room/DM chat packet or incoming direct invite / inbox alert    | `toku-worker`             | Sends opaque Web Push wake payload (`VAPID` via `web-push`) to recipient endpoints and prunes `404`/`410` expired rows.                                                            | `push_subscriptions`                           |
| **`CLEANUP_EXPIRED_ROOMS`**  | Cron  | Every 15 minutes (`*/15 * * * *`)                                      | Worker Internal Scheduler | Deletes expired rooms (`WHERE expires_at < NOW()`). Relies on `ON DELETE CASCADE` to atomically purge all child messages and receipts.                                             | `rooms` (`room_messages`, `delivery_receipts`) |
| **`CLEANUP_EXPIRED_BANS`**   | Cron  | Hourly (`0 * * * *`)                                                   | Worker Internal Scheduler | Prunes expired bans (`WHERE expires_at < NOW()`) to keep the table compact for microsecond inline index scans on socket connect.                                                   | `active_bans`                                  |
| **`CLEANUP_STALE_RECEIPTS`** | Cron  | Daily (`0 2 * * *`)                                                    | Worker Internal Scheduler | Marks unclaimed offline receipts as `'EXPIRED'` if room reached absolute expiration deadline without delivery.                                                                     | `delivery_receipts`                            |
| **`CLEANUP_INCIDENT_LOGS`**  | Cron  | Weekly (`0 3 * * 0`)                                                   | Worker Internal Scheduler | Permanently prunes security logs older than 7 days to preserve zero-knowledge, privacy-first data retention principles.                                                            | `security_incident_log`                        |

### 6.3 Event-Driven Job Definitions

#### 1. `TRACK_MESSAGE`

- **Trigger**: Server validates an incoming binary `CHAT_MESSAGE` frame and fans it out.
- **Job Payload**:
  ```json
  {
    "type": "TRACK_MESSAGE",
    "roomToken": "rm_xxxxxxxx",
    "msgId": 42,
    "ciphertextHex": "a1b2c3...",
    "ivHex": "d4e5f6...",
    "recipientHashes": ["hash_bob", "hash_carol"],
    "createdAt": 1731675600000
  }
  ```
- **Worker Execution (Atomic Transaction)**:
  ```sql
  -- 1. Insert encrypted payload into vault
  INSERT INTO room_messages (room_token, message_id, ciphertext, iv, created_at)
  VALUES ($1, $2, decode($3, 'hex'), decode($4, 'hex'), to_timestamp($5 / 1000.0));

  -- 2. Create pending delivery receipts for all room recipients
  INSERT INTO delivery_receipts (room_token, recipient_hash, message_id, status)
  VALUES ($1, unnest($recipients::text[]), $2, 'PENDING');
  ```

#### 2. `MARK_DELIVERED`

- **Trigger**: Server receives a `DELIVERY_ACK` binary frame from a recipient.
- **Job Payload**:
  ```json
  {
    "type": "MARK_DELIVERED",
    "roomToken": "rm_xxxxxxxx",
    "msgId": 42,
    "recipientHash": "hash_bob",
    "deliveredAt": 1731675601200
  }
  ```
- **Worker Execution**:
  ```sql
  -- 1. Mark receipt delivered
  UPDATE delivery_receipts
  SET
    status = 'DELIVERED',
    delivered_at = to_timestamp($4 / 1000.0)
  WHERE
    room_token = $1
    AND message_id = $2
    AND recipient_hash = $3;
  
  -- 2. Burn-after-read check (optional flag):
  -- If all recipients have delivered_at set, purge ciphertext immediately:
  DELETE FROM room_messages
  WHERE
    room_token = $1
    AND message_id = $2
    AND NOT EXISTS (
      SELECT
        1
      FROM
        delivery_receipts
      WHERE
        room_token = $1
        AND message_id = $2
        AND status = 'PENDING'
    );
  ```

#### 3. `LOG_INCIDENT`

- **Trigger**: Ingress gateway detects invalid magic bytes, frame boundary overruns, or rate-limit violations.
- **Job Payload**:
  ```json
  {
    "type": "LOG_INCIDENT",
    "identityHash": "hash_attacker",
    "incidentType": "MALFORMED_FRAME",
    "roomToken": "rm_xxxxxxxx",
    "occurredAt": 1731675602000
  }
  ```
- **Worker Execution**:
  ```sql
  -- 1. Record security audit log
  INSERT INTO
    security_incident_log (
      identity_hash,
      incident_type,
      room_token,
      occurred_at
    )
  VALUES
    ($1, $2, $3, to_timestamp($4 / 1000.0));
  
  -- 2. Check escalation threshold (>= 5 incidents in last 10 minutes)
  -- If threshold tripped, enforce 1-hour active ban:
  INSERT INTO
    active_bans (identity_hash, reason, banned_at, expires_at)
  SELECT
    $1,
    'Automated rate limit / protocol breach escalation',
    NOW(),
    NOW() + INTERVAL '1 hour'
  WHERE
    (
      SELECT
        COUNT(*)
      FROM
        security_incident_log
      WHERE
        identity_hash = $1
        AND occurred_at > NOW() - INTERVAL '10 minutes'
    ) >= 5
  ON CONFLICT (identity_hash) DO UPDATE
  SET
    expires_at = NOW() + INTERVAL '1 hour';
  ```

### 6.4 Scheduled Sweeper Jobs (Cron Maintenance)

| Cron Job                 | Frequency                     | SQL Operation                                                                                                                                    | Purpose                                                                                                                |
| :----------------------- | :---------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| `CLEANUP_EXPIRED_ROOMS`  | Every 15 min (`*/15 * * * *`) | `DELETE FROM rooms WHERE expires_at IS NOT NULL AND expires_at <= NOW();`                                                                        | Master room purge. Preserves long-lived `dm_` rows (`expires_at IS NULL`) and cascades expired rooms to child tables.  |
| `CLEANUP_EXPIRED_BANS`   | Hourly (`0 * * * *`)          | `DELETE FROM active_bans WHERE expires_at < NOW();`                                                                                              | Keeps the `active_bans` index shallow to maintain sub-millisecond query performance for inline connection gate checks. |
| `CLEANUP_STALE_RECEIPTS` | Daily (`0 2 * * *`)           | `UPDATE delivery_receipts SET status = 'EXPIRED' WHERE status = 'PENDING' AND room_token IN (SELECT token FROM rooms WHERE expires_at < NOW());` | Closes out abandoned offline message receipts for rooms that have reached their absolute lifespan.                     |
| `CLEANUP_INCIDENT_LOGS`  | Weekly (`0 3 * * 0`)          | `DELETE FROM security_incident_log WHERE occurred_at < NOW() - INTERVAL '7 days';`                                                               | Enforces zero-knowledge data retention by wiping security audit logs older than 7 days.                                |

---

## 7. Phased Feature Architecture Roadmap (One-by-One)

1. **[Implemented] Extended Room Lifespans & Long-Lived 1:1 DMs**: `rooms.expires_at` is nullable with `is_dm BOOLEAN`. Group rooms (`rm_`) support `60s` to `7d` (`604800s`), while 1:1 DMs (`dm_`) persist without forced TTL (`ttl = -1` in Redis) until cleared with mutual `Purge`.
2. **[Implemented] Zero-Knowledge Invite & Cross-Device Sharing**:
   - **URL Fragment Carrying Secret**: Client helpers in `apps/web/src/lib/share.ts` place keys inside `#<secret>` (`trytoku.xyz/dm/dm_xxx#<secret>`), never sent over HTTP, paired with `navigator.share` / clipboard sharing.
   - **Single-Use 6-Char Pairing Drops**: `@toku/crypto` derives blind `lookupHash = sha256("toku:pair:id:" + code)` and seals `{ token, isDm, secret }` locally; `POST /v1/api/invites/pairing` stores under `toku:pairing:<lookupHash>` (`NX EX 300`), and `POST /v1/api/invites/pairing/claim` (`5/min` rate limit) claims and destroys atomically via `GETDEL`.
   - **Direct In-App Encrypted Invite Relay**: `POST /v1/api/identities` registers Ed25519 + X25519 cards (`toku:identity:<pubKeyHash>`, verified with 60s signed window). `POST / GET / DELETE /v1/api/invites/direct` routes ephemeral ECDH + HKDF + AES-GCM invite envelopes via `toku:invites:<recipientHash>` (`7d` TTL, max 50 pending, $O(1)$ `HDEL` ack).
3. **[Implemented] App-Wide Zero-Knowledge Web Push (`VAPID` + `@toku/worker`)**:
   - `push_subscriptions` (`007_push_subscriptions.sql`) stores device push endpoints bound strictly to signed `pubKeyHash` keys (`POST / DELETE /v1/api/push/subscribe`, `GET /v1/api/push/vapid-public-key`).
   - WebSocket chat delivery (`ws/message.ts`) and direct in-app invites (`inviteService.ts`) dispatch `SEND_PUSH` BullMQ jobs carrying strictly opaque wake metadata (`{ eventType, channelToken }`, zero plaintext or sender identity).
   - Worker processor `pushProcessor.ts` delivers notifications via `web-push` and automatically deletes `404`/`410` expired endpoints. Frontend `sw.js`, `manifest.webmanifest`, and `apps/web/src/lib/push.ts` handle Service Worker wakeups and iOS Safari PWA Home Screen checks.
4. **[Implemented] First-Time Discovery, Dashboard Peer/Room Continuity, Green Dots & Ghost Mode**:
   - **Open Lobby & 1:1 Quick Match** (`/v1/api/lobby`): Opt-in discoverable peers (`25s` TTL), atomic 1:1 matchmaking (`30s` queue), and opt-in public rooms (`POST /v1/api/lobby/rooms`) allow first-time users with zero contacts to connect cleanly inside `toku`.
   - **Browser-Local Dashboard History** (`apps/web/src/lib/dashboard.ts`): Past DM contacts and joined rooms persist only on the user's device, letting them jump back into an ongoing `dm_` thread or automatically create and invite a new `dm_` session without server-side friend graphs.
   - **Presence Leases & Ghost Mode** (`/v1/api/presence` + `0x06 PRESENCE_PING`): Global (`toku:user-presence:<hash>`) and room (`toku:presence:<token>:<hash>`) leases use `"1"` vs `"ghost"` states to drive live green dots on Dashboards, Rooms, and DMs while masking Ghost Mode participants cleanly across all three views.
5. **[Next] Account-Free `/ask/:handle` & Anonymous Push Replies**:
   - Visitors submit questions without accounts while their browser silently generates a one-time X25519 `replyPubKey` in IndexedDB.
   - Owners reply cleanly into short-TTL dead-drops (`toku:reply:<dropId>`) encrypted to `replyPubKey`, firing a wake push alert strictly to `replyPubKeyHash` (or bookmark receipt) without revealing either side's identity.

```mermaid
flowchart LR
  Visitor["Visitor (/ask/:handle)"] -->|"Gen 1-time replyPubKey"| Seal["Seal question + replyPubKey"]
  Seal -->|"Hashcash PoW + TLS"| InboxStore[("Redis Inbox Queue")]
  InboxStore -->|"Fetch + auto-sweep"| Owner["Inbox Owner"]
  Owner -->|"Encrypt reply to replyPubKey"| DeadDrop[("toku:reply:<dropId>")]
  DeadDrop -->|"Enqueue SEND_PUSH"| Worker["@toku/worker (VAPID)"]
  Worker -->|"Opaque wake ping"| Visitor
```

---

## 8. Plain-English Study Guide (How to Explain `toku`)

If someone asks how `toku` works under the hood without storing passwords, leaking messages, or forcing signups, here is the simple breakdown of each mechanism:

### 8.1 Your Identity Is Just a Math Key (No Accounts Needed)

- Instead of signing up with an email and password, your browser creates a **keypair** locally (`Ed25519` for signing proof that a request came from you, and `X25519` derived from that same key for encrypting messages so only the receiver can unlock them).
- Your public ID is simply the `SHA-256` fingerprint (`pubKeyHash`) of that key. Anyone can verify your signature or encrypt a note to you, while only your device holds the private half.

### 8.2 Why Group Rooms Expire (Up to 7 Days) While 1:1 DMs Stay Open

- **Group Rooms (`rm_`)** act like temporary conference rooms: when created, Redis starts a strict countdown (`60s` up to `7 days` / `604,800s`) and PostgreSQL records an `expires_at` deadline. When people join or leave, the server copies the _remaining_ countdown instead of resetting it, so the room dies right on schedule and `ON DELETE CASCADE` wipes every message and receipt automatically.
- **1:1 Direct Messages (`dm_`)** work like an ongoing private line: Redis creates them **without an expiration clock** (`ttl = -1`), and PostgreSQL leaves `expires_at = NULL`, so the conversation survives restarts and weeks of inactivity. Individual messages can still have short **burn timers**, and clicking **Purge** deletes both screens immediately (`DELETE /v1/api/rooms/:token`).

### 8.3 Sharing Links & Passwords Without WhatsApp

`toku` gives users three clean ways to invite someone across Mac, Windows, iPhone, and Android without copying two separate things into another chat app:

1. **`#fragment` Invite Links + Native Share (`buildShareUrl` / `shareInviteLink`)**:
   - The URL looks like `trytoku.xyz/dm/dm_8f2a#<secret>`. Everything after `#` stays **strictly inside the browser** and is never included in HTTP requests to the server.
   - Tapping Share triggers the phone or Mac's native share sheet (AirDrop, iMessage, Nearby Share) with one click.
2. **6-Character Single-Use Pairing Codes (`sealPairingPayload` + `GETDEL`)**:
   - Great when moving between your laptop and phone without opening any social app.
   - Your laptop invents a code like `K7M-4P2`, hashes one version (`lookupHash`) to name a hidden mailbox on the server, and encrypts the room link + password locally with a second key derived from the code.
   - The server **never sees the code or the room secret**. Your phone types `K7M-4P2`, looks up the mailbox via `POST /v1/api/invites/pairing/claim`, and Redis runs `GETDEL` to hand over the encrypted box and destroy it in the exact same step (5-minute limit, max 5 guesses/min per IP).
3. **Direct In-App Encrypted Invites (`/v1/api/identities` + `/v1/api/invites/direct`)**:
   - If you already know your friend's `toku` ID (`pubKeyHash`), your browser fetches their public encryption key card, locks `{ token, secret }` inside an encrypted envelope only they can unlock, and signs it so spoofing is blocked.
   - The server drops the locked envelope in their Redis invite box (`toku:invites:<theirHash>`) and wakes them up via Web Push. When they open it, their browser unlocks the link and deletes the envelope in $O(1)$ (`HDEL`).

### 8.4 Zero-Knowledge Web Push Notifications (`VAPID` + Worker)

- Push notifications always travel through Apple (APNs) or Google (FCM) servers first. If `toku` sent message text or sender names inside a push notification, Apple and Google could read them.
- **How `toku` prevents leaks**:
  1. Your browser subscribes to push via our **Service Worker** (`/sw.js`) and signs the push endpoint URL with your `Ed25519` private key so nobody else can hijack or delete your alerts.
  2. When a message arrives while you are offline (or someone sends you an in-app invite), the API server drops a lightweight `SEND_PUSH` task into BullMQ so live sockets never slow down.
  3. `@toku/worker` sends an **empty "wake up" ping** (`{ type: "CHAT_MESSAGE", channelToken: "dm_..." }`, zero text, zero sender). Your device's Service Worker wakes up and shows `"New encrypted message"`; tapping it opens the chat where your browser decrypts locally.
  4. If a browser token expires (`404` or `410 Gone` from Apple/Google), the worker deletes that dead row from PostgreSQL automatically.
  5. **iOS Safari Note**: Apple only enables Web Push for web apps after tapping **"Add to Home Screen"** (installing the PWA via `manifest.webmanifest`). Desktop browsers and Android Chrome work right inside a normal tab.

### 8.5 First-Time Discovery, Dashboard History, Green Dots & Ghost Mode

Vutu's edge cases highlight four connected behaviors for real users using `toku`:

1. **Starting a DM or Room When You Know Nobody Yet (`/v1/api/lobby`)**:
   - If you already know a friend outside `toku`, sharing a `#fragment` link, 6-char pairing code, or direct `pubKeyHash` invite works seamlessly.
   - If you are brand new and know nobody, you can open the opt-in **Open Lobby** (`GET /v1/api/lobby`), pick an online user who marked themselves discoverable (25s live TTL, never permanent), hit **Quick 1:1 Match** (`POST /v1/api/lobby/match`), or join an active opt-in **Public Room** (`POST /v1/api/lobby/rooms`). When two strangers pair, the initiator's browser still creates an end-to-end encrypted `dm_` room and seals the secret directly for the peer, so zero-knowledge rules never break.
2. **Remembering Past DMs & Rooms on Your Dashboard Without a Server Social Graph (`apps/web/src/lib/dashboard.ts`)**:
   - The server should **never** store a database table saying "Alice talks to Bob". Instead, your own browser stores your recent `SavedDmPeer` list and `SavedRoomEntry` list locally under your `pubKeyHash`.
   - When you leave a DM or close a tab and come back later, Bob stays listed on your Dashboard. Tapping Bob either rejoins the existing long-lived `dm_` channel (`expires_at = NULL`) or, if it was previously purged, creates a fresh `dm_` channel and seals a direct encrypted invite to Bob (waking him with a push notification). The same applies to active `rm_` rooms until their timer expires.
3. **Green Dots via 20-Second Presence Leases (`/v1/api/presence` + Redis)**:
   - How does your Dashboard show a green dot next to Bob even when neither of you currently has a chat WebSocket open?
   - Every active browser renews a tiny **20-second Redis key** (`toku:user-presence:<pubKeyHash>`) every ~7 seconds while open (`PUT /v1/api/presence/heartbeat`). Your Dashboard asks `POST /v1/api/presence/query` with your saved peer hashes and room tokens, and Redis checks them in one fast batch (`MGET`). If Bob closes his tab or loses signal, his key expires cleanly after 20 seconds and his dot turns grey without cron cleanup.
4. **Ghost Mode Across DMs, Rooms & Dashboard (`"1"` vs `"ghost"`)**:
   - Suppose you want to read messages or browse your Dashboard quietly without showing a green dot.
   - Turning **Ghost Mode ON** stores `"ghost"` instead of `"1"` in both your global lease (`toku:user-presence:<hash>`) and room socket lease (`toku:presence:<room>:<hash>`). You can even toggle Ghost Mode mid-chat over the binary WebSocket wire (`0x06 PRESENCE_PING` with a 1-byte ghost flag).
   - **Why storing `"ghost"` is smarter than deleting presence**: The server still knows your WebSocket is live so it delivers incoming encrypted frames directly without sending noisy offline Web Push notifications, yet `ROOM_STATE`, `POST /v1/api/presence/query`, and Open Lobby filters only return `"1"` users, keeping your green dot hidden everywhere.
