# toku

Zero-knowledge, account-free encrypted messaging (`trytoku.xyz`). Browser-local keys encrypt payloads before leaving the device; servers store and route ciphertext only.

## Channels

- **Anonymous Public Inbox (`/ask/:handle`)**: Hashcash PoW + X25519 sealed questions with throwaway-key anonymous Web Push replies and client-side PNG reply cards.
- **1:1 Direct Messages (`dm_<token>`)**: Persistent two-party E2EE rooms (`0xaa` binary WebSockets) with geometric key identicons, per-message burn timers, Ghost Mode, Open Lobby, and mutual instant purge.
- **Timed Group Rooms (`rm_<token>`)**: Non-extending ephemeral rooms (`60s` to `7d`) with optional passphrase gating and automatic expiry cleanup.

## Monorepo Layout

| Path                | Package          | Role                                             |
| :------------------ | :--------------- | :----------------------------------------------- |
| `apps/api`          | `@toku/api`      | Hono REST API (`/v1/api`) and binary WS gateway  |
| `apps/worker`       | `@toku/worker`   | BullMQ sweeper and opaque Web Push worker        |
| `apps/web`          | `@toku/client`   | React, Vite, Tailwind CSS v4 frontend and PWA    |
| `packages/crypto`   | `@toku/crypto`   | AES-GCM, Ed25519, X25519, HKDF, pairing, PoW     |
| `packages/protocol` | `@toku/protocol` | Binary `0xaa` WebSocket frame encoder/decoder    |
| `packages/redis`    | `@toku/redis`    | Room TTLs, presence, lobby, inbox, rate limits   |
| `packages/db`       | `@toku/db`       | PostgreSQL (`postgres.js`) schema and migrations |
| `packages/env`      | `@toku/env`      | Runtime environment validation schemas           |

## Local Setup

Requires [Bun](https://bun.sh) and Docker.

```bash
bun install
cp .env.example .env
docker compose up -d postgres redis
bun run db:migrate
bun run dev
```

Common checks:

```bash
bun run check-types
bun run lint
bun run build
bun run test
```

## Docs

- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [AGENTS.md](./AGENTS.md)
- [docs/BACKEND.md](./docs/BACKEND.md)
- [docs/FRONTEND.md](./docs/FRONTEND.md)
- [docs/DESIGN.md](./docs/DESIGN.md)
- [docs/SKILLS.md](./docs/SKILLS.md)
