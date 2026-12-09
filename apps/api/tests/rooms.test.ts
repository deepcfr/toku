import { beforeAll, describe, expect, it } from "bun:test";
import {
  bytesToHex,
  computePubKeyHash,
  generateIdentityKeypair,
  sign,
  SignedAuthMessages,
  toAgreementPublic,
} from "@toku/crypto";
import { RedisKeys } from "@toku/redis";
import app from "../src/app";
import { db } from "../src/db";
import { connectRedis, redis } from "../src/redis";

const utf8 = new TextEncoder();

function signMsg(
  kp: ReturnType<typeof generateIdentityKeypair>,
  message: string
) {
  return bytesToHex(
    sign({
      identityPriv: kp.privateKey,
      message: Uint8Array.from(utf8.encode(message)),
    })
  );
}

let testIpCounter = 1;
function nextTestIp() {
  return `10.42.${Math.floor(testIpCounter / 250)}.${(testIpCounter++ % 250) + 1}`;
}

function testRequest(
  path: string,
  options: RequestInit = {},
  ip = nextTestIp()
) {
  const headers = new Headers(options.headers);
  if (!headers.has("x-forwarded-for")) {
    headers.set("x-forwarded-for", ip);
  }
  return app.request(path, { ...options, headers });
}

beforeAll(async () => {
  await connectRedis();
});

describe("Room HTTP API Lifecycle", () => {
  describe("POST /v1/api/rooms (Create Room)", () => {
    it("creates a group room with defaults and persists to both Postgres and Redis", async () => {
      const res = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "test_pw_hash_group",
          maxParticipants: 8,
          isDm: false,
        }),
      });

      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.token).toStartWith("rm_");
      expect(json.data.creatorKey).toStartWith("cr_");
      expect(json.data.memberCount).toBe(0);
      expect(json.data.maxParticipants).toBe(8);
      expect(json.data.isDm).toBe(false);
      expect(json.data.remainingSeconds).toBe(300);

      const token = json.data.token;

      // verify write-through persistence in Postgres
      const [pgRow] =
        await db`SELECT token, expires_at FROM rooms WHERE token = ${token}`;
      expect(pgRow).toBeDefined();
      expect(pgRow?.token).toBe(token);

      // verify hot cache in Redis with TTL
      const redisHash = await redis.client.hGetAll(RedisKeys.room(token));
      expect(redisHash.password_hash).toBe("test_pw_hash_group");
      expect(redisHash.member_count).toBe("0");
      expect(redisHash.is_dm).toBe("0");

      const redisTtl = await redis.client.ttl(RedisKeys.room(token));
      expect(redisTtl).toBeGreaterThan(0);
      expect(redisTtl).toBeLessThanOrEqual(300);

      // cleanup
      await app.request(`/v1/api/rooms/${token}`, {
        method: "DELETE",
        headers: { "x-creator-key": json.data.creatorKey },
      });
    });

    it("creates a 7-day group room (604800s) above the previous 24h ceiling", async () => {
      const sevenDays = 7 * 24 * 60 * 60;
      const res = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: sevenDays,
          passwordHash: "test_pw_hash_7d",
          isDm: false,
        }),
      });

      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.data.token).toStartWith("rm_");
      expect(json.data.remainingSeconds).toBe(sevenDays);
      expect(json.data.expiresAt).toBeGreaterThan(Date.now());

      await app.request(`/v1/api/rooms/${json.data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": json.data.creatorKey },
      });
    });

    it("creates a long-lived 1:1 DM room without forced expiration and enforces 2 participants", async () => {
      const res = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passwordHash: "test_pw_hash_dm",
          isDm: true,
          maxParticipants: 10, // should be forced to 2
        }),
      });

      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.data.token).toStartWith("dm_");
      expect(json.data.isDm).toBe(true);
      expect(json.data.maxParticipants).toBe(2);
      expect(json.data.expiresAt).toBeNull();
      expect(json.data.remainingSeconds).toBeNull();

      const redisTtl = await redis.client.ttl(RedisKeys.room(json.data.token));
      expect(redisTtl).toBe(-1);

      const [pgRow] =
        await db`SELECT token, expires_at, is_dm FROM rooms WHERE token = ${json.data.token}`;
      expect(pgRow?.expires_at).toBeNull();
      expect(pgRow?.is_dm).toBe(true);

      // cleanup
      await app.request(`/v1/api/rooms/${json.data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": json.data.creatorKey },
      });
    });

    it("rejects invalid room creation input (< 60s duration)", async () => {
      const res = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 30, // below min: 60
          passwordHash: "test_pw_hash",
        }),
      });

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error).toBeDefined();
    });
  });

  describe("GET /v1/api/rooms/:token (Metadata & Cache Hierarchy)", () => {
    it("returns metadata directly from Redis cache first", async () => {
      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "cache_first_test",
        }),
      });
      const { data } = await createRes.json();

      const getRes = await testRequest(`/v1/api/rooms/${data.token}`);
      expect(getRes.status).toBe(200);
      const getJson = await getRes.json();
      expect(getJson.success).toBe(true);
      expect(getJson.data.token).toBe(data.token);
      expect(getJson.data.remainingSeconds).toBeGreaterThan(0);

      // cleanup
      await app.request(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": data.creatorKey },
      });
    });

    it("falls back to PostgreSQL when Redis cache misses for an active room", async () => {
      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "fallback_test",
        }),
      });
      const { data } = await createRes.json();

      // deliberately evict key from Redis to simulate cache miss / server restart
      await redis.client.del(RedisKeys.room(data.token));

      // request should fall back to DB and succeed
      const getRes = await testRequest(`/v1/api/rooms/${data.token}`);
      expect(getRes.status).toBe(200);
      const getJson = await getRes.json();
      expect(getJson.data.token).toBe(data.token);
      expect(getJson.data.remainingSeconds).toBeGreaterThan(0);

      // cleanup from DB
      await db`DELETE FROM rooms WHERE token = ${data.token}`;
    });

    it("returns 410 Gone when room has expired in PostgreSQL", async () => {
      const expiredToken = "rm_expired_mock_token_999";
      await db`
        INSERT INTO rooms (token, created_at, expires_at)
        VALUES (${expiredToken}, ${new Date(Date.now() - 10000)}, ${new Date(Date.now() - 1000)})
        ON CONFLICT (token) DO UPDATE SET expires_at = ${new Date(Date.now() - 1000)}
      `;

      const getRes = await testRequest(`/v1/api/rooms/${expiredToken}`);
      expect(getRes.status).toBe(410);
      const json = await getRes.json();
      expect(json.code).toBe("GONE");

      // cleanup
      await db`DELETE FROM rooms WHERE token = ${expiredToken}`;
    });

    it("returns 404 Not Found for non-existent room token", async () => {
      const getRes = await testRequest(
        "/v1/api/rooms/rm_non_existent_token_000"
      );
      expect(getRes.status).toBe(404);
      const json = await getRes.json();
      expect(json.code).toBe("NOT_FOUND");
    });
  });

  describe("POST /v1/api/rooms/:token/verify (Password Proof)", () => {
    it("returns 200 when client password proof matches constant-time comparison", async () => {
      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "secret_salt_and_hash_xyz",
        }),
      });
      const { data } = await createRes.json();

      const verifyRes = await testRequest(
        `/v1/api/rooms/${data.token}/verify`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ passwordProof: "secret_salt_and_hash_xyz" }),
        }
      );

      expect(verifyRes.status).toBe(200);
      const verifyJson = await verifyRes.json();
      expect(verifyJson.verified).toBe(true);

      // cleanup
      await app.request(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": data.creatorKey },
      });
    });

    it("returns 401 Unauthorized when password proof is incorrect", async () => {
      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "correct_proof",
        }),
      });
      const { data } = await createRes.json();

      const verifyRes = await testRequest(
        `/v1/api/rooms/${data.token}/verify`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ passwordProof: "wrong_proof" }),
        }
      );

      expect(verifyRes.status).toBe(401);
      const verifyJson = await verifyRes.json();
      expect(verifyJson.code).toBe("UNAUTHORIZED");

      // cleanup
      await app.request(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": data.creatorKey },
      });
    });
  });

  describe("DELETE /v1/api/rooms/:token (Purge Authority)", () => {
    it("denies group room deletion without creator key (403 Forbidden)", async () => {
      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "group_pw",
          isDm: false,
        }),
      });
      const { data } = await createRes.json();

      // Guest attempts delete with only password proof
      const delRes = await testRequest(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passwordProof: "group_pw" }),
      });

      expect(delRes.status).toBe(403);
      const json = await delRes.json();
      expect(json.code).toBe("FORBIDDEN");

      // cleanup with valid creator key
      await app.request(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": data.creatorKey },
      });
    });

    it("denies group room deletion with invalid creator key", async () => {
      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "group_pw_2",
          isDm: false,
        }),
      });
      const { data } = await createRes.json();

      const delRes = await testRequest(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": "cr_invalid_key_attempt" },
      });

      expect(delRes.status).toBe(403);

      // cleanup
      await app.request(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": data.creatorKey },
      });
    });

    it("purges group room with valid creator key from both Redis and Postgres", async () => {
      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "purge_pw",
          isDm: false,
        }),
      });
      const { data } = await createRes.json();

      const delRes = await testRequest(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": data.creatorKey },
      });

      expect(delRes.status).toBe(200);
      const delJson = await delRes.json();
      expect(delJson.success).toBe(true);

      // Verify erased from Redis
      const redisExists = await redis.client.exists(RedisKeys.room(data.token));
      expect(redisExists).toBe(0);

      // Verify erased from Postgres
      const [pgRow] =
        await db`SELECT token FROM rooms WHERE token = ${data.token}`;
      expect(pgRow).toBeUndefined();

      // Subsequent GET returns 404
      const getRes = await testRequest(`/v1/api/rooms/${data.token}`);
      expect(getRes.status).toBe(404);
    });

    it("allows 1:1 DM deletion by counterparty using passwordProof (Telegram-style purge for both)", async () => {
      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "shared_dm_secret",
          isDm: true,
        }),
      });
      const { data } = await createRes.json();

      // Counterparty (who does NOT have creatorKey) deletes using shared passwordProof
      const delRes = await testRequest(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passwordProof: "shared_dm_secret" }),
      });

      expect(delRes.status).toBe(200);

      // Verify completely purged from Redis and Postgres
      const redisExists = await redis.client.exists(RedisKeys.room(data.token));
      expect(redisExists).toBe(0);

      const [pgRow] =
        await db`SELECT token FROM rooms WHERE token = ${data.token}`;
      expect(pgRow).toBeUndefined();
    });
  });

  describe("Rate Limiting on Room Endpoints", () => {
    it("enforces sliding window rate limit on verify password per client+room target", async () => {
      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          durationSeconds: 300,
          passwordHash: "rate_limit_test_pw",
        }),
      });
      const { data } = await createRes.json();

      const attackerIp = nextTestIp();

      // Exhaust limit of 5 requests per minute
      for (let i = 0; i < 5; i++) {
        await testRequest(
          `/v1/api/rooms/${data.token}/verify`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ passwordProof: "wrong" }),
          },
          attackerIp
        );
      }

      // 6th request from attacker should get 429
      const rateLimitedRes = await testRequest(
        `/v1/api/rooms/${data.token}/verify`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ passwordProof: "wrong" }),
        },
        attackerIp
      );

      expect(rateLimitedRes.status).toBe(429);
      const json = await rateLimitedRes.json();
      expect(json.code).toBe("RATE_LIMIT_EXCEEDED");
      expect(rateLimitedRes.headers.get("retry-after")).toBeDefined();

      // A different IP target should still be allowed (compound key prevents cross-client collateral damage)
      const harmlessIp = nextTestIp();
      const allowedRes = await testRequest(
        `/v1/api/rooms/${data.token}/verify`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ passwordProof: "rate_limit_test_pw" }),
        },
        harmlessIp
      );
      expect(allowedRes.status).toBe(200);

      // cleanup
      await app.request(`/v1/api/rooms/${data.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": json.data.creatorKey },
      });
    });
  });

  describe("Room Join, Keyring, Leave & Message Burn (/join, /keys, /leave, /messages/:msgId)", () => {
    it("authenticates join with password + signature, enforces DM capacity, supports keyring read/leave, and burns messages", async () => {
      const alice = generateIdentityKeypair();
      const bob = generateIdentityKeypair();
      const eve = generateIdentityKeypair();
      const aliceHash = await computePubKeyHash(alice.publicKey);
      const bobHash = await computePubKeyHash(bob.publicKey);
      const eveHash = await computePubKeyHash(eve.publicKey);

      const createRes = await testRequest("/v1/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passwordHash: "dm_secret_proof",
          isDm: true,
        }),
      });
      expect(createRes.status).toBe(201);
      const dm = (await createRes.json()).data;

      // Wrong password rejected even with valid signature
      const badTs = Date.now();
      const badJoin = await testRequest(`/v1/api/rooms/${dm.token}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passwordProof: "wrong",
          identityPubHex: bytesToHex(alice.publicKey),
          timestamp: badTs,
          signatureHex: signMsg(
            alice,
            SignedAuthMessages.joinRoom(aliceHash, dm.token, badTs)
          ),
        }),
      });
      expect(badJoin.status).toBe(401);

      // Alice joins twice (rejoin must stay idempotent without inflating count)
      for (let i = 0; i < 2; i++) {
        const ts = Date.now();
        const res = await testRequest(`/v1/api/rooms/${dm.token}/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passwordProof: "dm_secret_proof",
            identityPubHex: bytesToHex(alice.publicKey),
            timestamp: ts,
            signatureHex: signMsg(
              alice,
              SignedAuthMessages.joinRoom(aliceHash, dm.token, ts)
            ),
          }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.room.memberCount).toBe(1);
        expect(body.data.keyring[aliceHash]).toBe(
          bytesToHex(toAgreementPublic(alice.publicKey))
        );
      }

      // Bob joins (fills 2-seat DM)
      const tsBob = Date.now();
      const bobJoin = await testRequest(`/v1/api/rooms/${dm.token}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passwordProof: "dm_secret_proof",
          identityPubHex: bytesToHex(bob.publicKey),
          timestamp: tsBob,
          signatureHex: signMsg(
            bob,
            SignedAuthMessages.joinRoom(bobHash, dm.token, tsBob)
          ),
        }),
      });
      expect(bobJoin.status).toBe(200);
      const bobBody = await bobJoin.json();
      expect(bobBody.data.room.memberCount).toBe(2);
      expect(Object.keys(bobBody.data.keyring)).toHaveLength(2);

      // Eve rejected at 409 ROOM_FULL
      const tsEve = Date.now();
      const eveJoin = await testRequest(`/v1/api/rooms/${dm.token}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passwordProof: "dm_secret_proof",
          identityPubHex: bytesToHex(eve.publicKey),
          timestamp: tsEve,
          signatureHex: signMsg(
            eve,
            SignedAuthMessages.joinRoom(eveHash, dm.token, tsEve)
          ),
        }),
      });
      expect(eveJoin.status).toBe(409);

      // Member reads keyring; non-member Eve gets 403
      const tsKeys = Date.now();
      const keysRes = await testRequest(`/v1/api/rooms/${dm.token}/keys`, {
        headers: {
          "x-toku-pub": bytesToHex(alice.publicKey),
          "x-toku-ts": String(tsKeys),
          "x-toku-sig": signMsg(
            alice,
            SignedAuthMessages.getRoomKeys(aliceHash, dm.token, tsKeys)
          ),
        },
      });
      expect(keysRes.status).toBe(200);

      const tsEveKeys = Date.now();
      const eveKeysRes = await testRequest(`/v1/api/rooms/${dm.token}/keys`, {
        headers: {
          "x-toku-pub": bytesToHex(eve.publicKey),
          "x-toku-ts": String(tsEveKeys),
          "x-toku-sig": signMsg(
            eve,
            SignedAuthMessages.getRoomKeys(eveHash, dm.token, tsEveKeys)
          ),
        },
      });
      expect(eveKeysRes.status).toBe(403);

      // Seed a ciphertext row and burn via DELETE /messages/:msgId
      await db`
        INSERT INTO room_messages (room_token, message_id, ciphertext, iv, burn_after_read)
        VALUES (${dm.token}, 77, '\\xdeadbeef'::bytea, '\\x00112233445566778899aabb'::bytea, true)
      `;
      const tsBurn = Date.now();
      const burnRes = await testRequest(
        `/v1/api/rooms/${dm.token}/messages/77`,
        {
          method: "DELETE",
          headers: {
            "x-toku-pub": bytesToHex(alice.publicKey),
            "x-toku-ts": String(tsBurn),
            "x-toku-sig": signMsg(
              alice,
              SignedAuthMessages.burnRoomMessage(
                aliceHash,
                dm.token,
                77,
                tsBurn
              )
            ),
          },
        }
      );
      expect(burnRes.status).toBe(200);
      expect((await burnRes.json()).data.purged).toBe(true);

      // Bob leaves cleanly -> count returns to 1
      const tsLeave = Date.now();
      const leaveRes = await testRequest(`/v1/api/rooms/${dm.token}/leave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identityPubHex: bytesToHex(bob.publicKey),
          timestamp: tsLeave,
          signatureHex: signMsg(
            bob,
            SignedAuthMessages.leaveRoom(bobHash, dm.token, tsLeave)
          ),
        }),
      });
      expect(leaveRes.status).toBe(200);
      const metaAfterLeave = await (
        await testRequest(`/v1/api/rooms/${dm.token}`)
      ).json();
      expect(metaAfterLeave.data.memberCount).toBe(1);

      // Cleanup
      await app.request(`/v1/api/rooms/${dm.token}`, {
        method: "DELETE",
        headers: { "x-creator-key": dm.creatorKey },
      });
    });
  });
});
