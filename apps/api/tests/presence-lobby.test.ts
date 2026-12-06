import { beforeAll, describe, expect, it } from "bun:test";
import type { WSContext } from "hono/ws";
import {
  bytesToHex,
  computePubKeyHash,
  generateIdentityKeypair,
  sign,
  SignedAuthMessages,
} from "@toku/crypto";
import { RedisKeys } from "@toku/redis";
import app from "../src/app";
import { connectRedis, redis } from "../src/redis";
import { addMemberToRoom } from "../src/services/roomService";
import { handleClose, handleOpen } from "../src/ws/connection";

const utf8 = new TextEncoder();

let ipCounter = 50;
function nextTestIp() {
  return `10.88.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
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

function signPayload(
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

beforeAll(async () => {
  await connectRedis();
});

describe("Presence Leases, Ghost Mode & Open Lobby API", () => {
  it("tracks global green-dot leases and hides Ghost Mode users from Dashboard queries", async () => {
    const alice = generateIdentityKeypair();
    const bob = generateIdentityKeypair();
    const aliceHash = await computePubKeyHash(alice.publicKey);
    const bobHash = await computePubKeyHash(bob.publicKey);
    const now = Date.now();

    // Alice visible, Bob in Ghost Mode
    const aliceRes = await testRequest("/v1/api/presence/heartbeat", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(alice.publicKey),
        timestamp: now,
        signatureHex: signPayload(
          alice,
          SignedAuthMessages.heartbeatPresence(aliceHash, false, now)
        ),
        ghost: false,
      }),
    });
    expect(aliceRes.status).toBe(200);

    const bobRes = await testRequest("/v1/api/presence/heartbeat", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(bob.publicKey),
        timestamp: now,
        signatureHex: signPayload(
          bob,
          SignedAuthMessages.heartbeatPresence(bobHash, true, now)
        ),
        ghost: true,
      }),
    });
    expect(bobRes.status).toBe(200);

    const queryRes = await testRequest("/v1/api/presence/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        peerHashes: [aliceHash, bobHash],
      }),
    });
    expect(queryRes.status).toBe(200);
    const queryJson = await queryRes.json();
    expect(queryJson.data.onlinePeers[aliceHash]).toBe(true);
    expect(queryJson.data.onlinePeers[bobHash]).toBe(false);

    // Clear Alice via signed DELETE
    const delTs = Date.now();
    const delRes = await testRequest("/v1/api/presence/heartbeat", {
      method: "DELETE",
      headers: {
        "x-toku-pub": bytesToHex(alice.publicKey),
        "x-toku-ts": String(delTs),
        "x-toku-sig": signPayload(
          alice,
          SignedAuthMessages.offlinePresence(aliceHash, delTs)
        ),
      },
    });
    expect(delRes.status).toBe(200);

    const afterRes = await testRequest("/v1/api/presence/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peerHashes: [aliceHash, bobHash] }),
    });
    const afterJson = await afterRes.json();
    expect(afterJson.data.onlinePeers[aliceHash]).toBe(false);
    expect(afterJson.data.onlinePeers[bobHash]).toBe(false);

    await redis.client.del([
      RedisKeys.userPresence(aliceHash),
      RedisKeys.userPresence(bobHash),
    ]);
  });

  it("allows first-time users to discover peers & quick-match 1:1 DMs without external links", async () => {
    const alice = generateIdentityKeypair();
    const bob = generateIdentityKeypair();
    const aliceHash = await computePubKeyHash(alice.publicKey);
    const bobHash = await computePubKeyHash(bob.publicKey);
    const now = Date.now();

    // Alice publishes herself to the Open Lobby
    const pubRes = await testRequest("/v1/api/lobby/presence", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(alice.publicKey),
        timestamp: now,
        signatureHex: signPayload(
          alice,
          SignedAuthMessages.setLobbyPresence(aliceHash, true, now)
        ),
        discoverable: true,
        ghost: false,
        displayLabel: "Alice",
        topic: "Looking to chat",
      }),
    });
    expect(pubRes.status).toBe(200);

    // Bob opens Lobby and sees Alice online with a green dot
    const listRes = await testRequest("/v1/api/lobby");
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    const foundAlice = listJson.data.peers.find(
      (p: { pubKeyHash: string }) => p.pubKeyHash === aliceHash
    );
    expect(foundAlice).toBeDefined();
    expect(foundAlice.online).toBe(true);
    expect(foundAlice.displayLabel).toBe("Alice");

    // Switching Ghost Mode ON immediately removes Alice from the Open Lobby
    const ghostTs = Date.now();
    await testRequest("/v1/api/presence/heartbeat", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(alice.publicKey),
        timestamp: ghostTs,
        signatureHex: signPayload(
          alice,
          SignedAuthMessages.heartbeatPresence(aliceHash, true, ghostTs)
        ),
        ghost: true,
      }),
    });

    const listAfterGhost = await (await testRequest("/v1/api/lobby")).json();
    const aliceAfterGhost = listAfterGhost.data.peers.find(
      (p: { pubKeyHash: string }) => p.pubKeyHash === aliceHash
    );
    expect(aliceAfterGhost).toBeUndefined();

    // Quick 1:1 Matchmaking between Alice & Bob (both non-ghost)
    const m1Ts = Date.now();
    const match1 = await testRequest("/v1/api/lobby/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(alice.publicKey),
        timestamp: m1Ts,
        signatureHex: signPayload(
          alice,
          SignedAuthMessages.matchLobby(aliceHash, m1Ts)
        ),
        displayLabel: "Alice",
      }),
    });
    expect(match1.status).toBe(200);
    expect((await match1.json()).data.status).toBe("waiting");

    // Alice retrying does not self-match
    const m1RetryTs = Date.now();
    const match1Retry = await testRequest("/v1/api/lobby/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(alice.publicKey),
        timestamp: m1RetryTs,
        signatureHex: signPayload(
          alice,
          SignedAuthMessages.matchLobby(aliceHash, m1RetryTs)
        ),
        displayLabel: "Alice",
      }),
    });
    expect((await match1Retry.json()).data.status).toBe("waiting");

    // Bob enters -> atomically paired with Alice as initiator
    const m2Ts = Date.now();
    const match2 = await testRequest("/v1/api/lobby/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(bob.publicKey),
        timestamp: m2Ts,
        signatureHex: signPayload(
          bob,
          SignedAuthMessages.matchLobby(bobHash, m2Ts)
        ),
        displayLabel: "Bob",
      }),
    });
    expect(match2.status).toBe(200);
    const m2Json = await match2.json();
    expect(m2Json.data.status).toBe("matched");
    expect(m2Json.data.role).toBe("initiator");
    expect(m2Json.data.peer.pubKeyHash).toBe(aliceHash);

    await redis.client.del([
      RedisKeys.userPresence(aliceHash),
      RedisKeys.userPresence(bobHash),
      RedisKeys.identity(aliceHash),
      RedisKeys.identity(bobHash),
      RedisKeys.lobbyPeer(aliceHash),
      RedisKeys.lobbyPeer(bobHash),
      RedisKeys.lobbyMatchQueue(),
      RedisKeys.lobbyMatchActive(aliceHash),
      RedisKeys.lobbyMatchActive(bobHash),
    ]);
  });

  it("publishes opt-in public rooms in Open Lobby and unlists them when purged", async () => {
    const creator = generateIdentityKeypair();
    const stranger = generateIdentityKeypair();
    const creatorHash = await computePubKeyHash(creator.publicKey);
    const strangerHash = await computePubKeyHash(stranger.publicKey);

    const createRes = await testRequest("/v1/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        durationSeconds: 3600,
        passwordHash: "open_room_pw",
        maxParticipants: 10,
        isDm: false,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()).data;

    // Non-creator cannot publish
    const badTs = Date.now();
    const badRes = await testRequest("/v1/api/lobby/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(stranger.publicKey),
        timestamp: badTs,
        signatureHex: signPayload(
          stranger,
          SignedAuthMessages.publishLobbyRoom(
            strangerHash,
            created.token,
            badTs
          )
        ),
        roomToken: created.token,
        creatorKey: "wrong_creator_key",
        title: "Hijacked",
      }),
    });
    expect(badRes.status).toBe(403);

    // Creator publishes room cleanly
    const pubTs = Date.now();
    const pubRes = await testRequest("/v1/api/lobby/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(creator.publicKey),
        timestamp: pubTs,
        signatureHex: signPayload(
          creator,
          SignedAuthMessages.publishLobbyRoom(creatorHash, created.token, pubTs)
        ),
        roomToken: created.token,
        creatorKey: created.creatorKey,
        title: "Late Night Crypto Lounge",
        topic: "Ask anything",
        openSecret: "open_secret_123",
      }),
    });
    expect(pubRes.status).toBe(201);

    const lobbyRes = await (await testRequest("/v1/api/lobby")).json();
    const listedRoom = lobbyRes.data.rooms.find(
      (r: { roomToken: string }) => r.roomToken === created.token
    );
    expect(listedRoom).toBeDefined();
    expect(listedRoom.title).toBe("Late Night Crypto Lounge");

    // Verify Dashboard room presence respects Ghost Mode in onlineCount
    await addMemberToRoom({
      roomToken: created.token,
      pubKeyHash: creatorHash,
      publicKeyBytes: bytesToHex(creator.publicKey),
    });
    await addMemberToRoom({
      roomToken: created.token,
      pubKeyHash: strangerHash,
      publicKeyBytes: bytesToHex(stranger.publicKey),
    });
    const dummyWs = {
      send() {},
      close() {},
      readyState: 1,
      binaryType: "arraybuffer",
    } as unknown as WSContext;
    await handleOpen(created.token, creatorHash, dummyWs, false);
    await handleOpen(created.token, strangerHash, dummyWs, true);

    const dashQuery = await testRequest("/v1/api/presence/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomTokens: [created.token] }),
    });
    const dashJson = await dashQuery.json();
    expect(dashJson.data.rooms[created.token].active).toBe(true);
    expect(dashJson.data.rooms[created.token].onlineCount).toBe(1);

    await handleClose(created.token, creatorHash);
    await handleClose(created.token, strangerHash);

    // Purging room automatically removes it from Open Lobby too
    const purgeRes = await testRequest(`/v1/api/rooms/${created.token}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creatorKey: created.creatorKey }),
    });
    expect(purgeRes.status).toBe(200);

    const lobbyAfter = await (await testRequest("/v1/api/lobby")).json();
    const goneRoom = lobbyAfter.data.rooms.find(
      (r: { roomToken: string }) => r.roomToken === created.token
    );
    expect(goneRoom).toBeUndefined();
  });
});
