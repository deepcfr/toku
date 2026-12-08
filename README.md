# toku

**Zero-knowledge, account-free private messaging.** Browser-local keys encrypt everything before it touches the wire, leaving servers with opaque ciphertexts, short-lived Redis leases, and zero plaintext access.

![toku Zero-Knowledge E2EE Stack](./docs/assets/toku-stack.png)

> Interactive HTML diagram: [`docs/assets/toku-stack.html`](./docs/assets/toku-stack.html)

---

## Core Channels & Capabilities

1. **Anonymous Public Inbox (`trytoku.xyz/ask/:handle`)** _(In progress)_
   - Visitors submit questions without creating an account using Hashcash proof-of-work and browser-side sealed encryption.
   - Owners export clean `9:16` Story and `4:5` Question Cards rendered directly on-device.
2. **Long-Lived 1:1 Direct Messages (`dm_<token>`)**
   - Persistent two-party E2EE rooms (`expires_at = NULL`, Redis `ttl = -1`) until explicitly cleared with mutual **Purge**.
   - **Ways to connect:** `#fragment` invite URLs (never sent over HTTP), single-use 6-char pairing codes (`GETDEL`), signed X25519 direct invites, **Open Lobby** user pool, and **Random 1:1 Matchmaking** with identities kept secret.
   - **Privacy controls:** Geometric key identicons, tap-to-reveal hidden messages, per-message burn countdowns, tab-blur blackout, and **Ghost Mode**.
3. **Timed Group Rooms (`rm_<token>`)**
   - Fixed, non-extending lifespans from `60s` up to `7 days` (`15m`, `1h`, `24h`, `7d`) with optional passphrase gating, open-lobby room listing, or private invite-only links.
4. **Presence Leases & Zero-Knowledge Web Push**
   - 20-second Redis leases power Dashboard green dots across DMs and rooms while hiding Ghost Mode sessions (`"ghost"` vs `"1"`).
   - Opaque VAPID push wakeups (`{ type, channelToken }`, zero message text or sender identity) via `@toku/worker` and `/sw.js` across desktop, Android, and iOS Home Screen PWAs.

---

## Monorepo Topology

Built with **Bun** and **Turborepo**. Shared packages stay decoupled; applications in `apps/*` compose them.

| Workspace           | Package          | Role                                                                                                                    |
| :------------------ | :--------------- | :---------------------------------------------------------------------------------------------------------------------- |
| `apps/api`          | `@toku/api`      | Hono REST lifecycle (`/v1/api/*`) and Bun `@hono/bun` `0xaa` binary WebSocket gateway                                   |
| `apps/worker`       | `@toku/worker`   | BullMQ job consumer (`TRACK_MESSAGE`, `MARK_DELIVERED`, `LOG_INCIDENT`, `SEND_PUSH`) and expiry sweepers                |
| `apps/web`          | `@toku/client`   | Vite + React 19 + Tailwind CSS v4 frontend, Service Worker PWA, landing showcase, and client crypto/lobby libs          |
| `packages/crypto`   | `@toku/crypto`   | WebCrypto `AES-256-GCM`, `Ed25519` signatures, `X25519` key agreement, `HKDF`, pairing codes, `SignedAuthMessages`      |
| `packages/protocol` | `@toku/protocol` | Raw binary wire frame encoder/decoder (`0xaa` magic byte, `DataView` bounds checking, 8 opcodes)                        |
| `packages/redis`    | `@toku/redis`    | Ephemeral room TTLs, `"1"`/`"ghost"` presence leases, `O(1)` offline queues, pairing drops, Open Lobby, Lua rate limits |
| `packages/db`       | `@toku/db`       | PostgreSQL (`postgres.js`) driver, migrations (`000` to `007`), and typed `snake_case` query rows                       |
| `packages/env`      | `@toku/env`      | Zod-validated runtime environment schemas for server, worker, and web                                                   |

---

## Local Development

**Package manager:** Bun only (`bun@1.3.14`). Never use `npm`, `pnpm`, or `yarn`.

```bash
# 1. Install workspace dependencies
bun install

# 2. Copy root environment template and adjust local secrets
cp .env.example .env

# 3. Start PostgreSQL 16 and Redis 7
docker compose up -d postgres redis

# 4. Run database migrations (000..007)
bun run db:migrate

# 5. Start all apps in development mode
bun run dev
```

### Verification Commands

```bash
bun run check-types   # TypeScript strict check across all workspaces
bun run lint          # ESLint across worker, api, and web
bun run format:check  # Prettier formatting + import sorting check
bun run build         # Production bundles across workspaces
bun run test          # Full test suite across crypto, protocol, worker, and api
```

---

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md): System design, trust boundary, roadmap, and Plain-English Study Guide
- [AGENTS.md](./AGENTS.md): Repository engineering rules, invariants, and collaboration workflow
- [docs/BACKEND.md](./docs/BACKEND.md): Wire protocol opcodes, PostgreSQL schema, Redis topology, REST/WS endpoints, and BullMQ jobs
- [docs/FRONTEND.md](./docs/FRONTEND.md): Client libraries (`share.ts`, `push.ts`, `dashboard.ts`, `presence.ts`, `lobby.ts`), PWA setup, and routes
- [docs/DESIGN.md](./docs/DESIGN.md): Light-monochrome CAD visual rules, typography, isometric geometry, and copy rules
- [docs/SKILLS.md](./docs/SKILLS.md): Installed global Antigravity skills inventory

---

## Future Deployment Sketch (Target Architecture)

When deploying `trytoku.xyz` later (after completing Step 5 `/ask/:handle` and interactive app routes):

1. **DNS & Edge (`Cloudflare`):** Point `trytoku.xyz` and `api.trytoku.xyz` through Cloudflare Free DNS for automatic TLS, WebSocket pass-through, and DDoS mitigation.
2. **Static Web (`@toku/client`):** Deploy `apps/web/dist` to Cloudflare Pages or Vercel (`trytoku.xyz`), keeping WebCrypto, `/sw.js`, and PNG exports zero-backend.
3. **API + Worker + Databases:** Run `@toku/api`, `@toku/worker`, `PostgreSQL 16`, and `Redis 7` inside one Docker Compose stack on a single VPS (e.g. Hetzner / DigitalOcean with Caddy/Cloudflare Tunnel ingress) or managed Railway/Fly services so WebSocket latency to Redis stays sub-millisecond.
4. **Secrets & Web Push:** Generate production `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (`mailto:push@trytoku.xyz` via Cloudflare Email Routing) and configure `CORS_ORIGIN=https://trytoku.xyz`.
