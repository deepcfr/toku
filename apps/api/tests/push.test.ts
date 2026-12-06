import { beforeAll, describe, expect, it } from "bun:test";
import {
  bytesToHex,
  computePubKeyHash,
  generateIdentityKeypair,
  sign,
  SignedAuthMessages,
} from "@toku/crypto";
import app from "../src/app";
import { db } from "../src/db";
import { connectRedis } from "../src/redis";

const utf8 = new TextEncoder();

let testIpCounter = 200;
function nextTestIp() {
  return `10.77.${Math.floor(testIpCounter / 250)}.${(testIpCounter++ % 250) + 1}`;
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

describe("Zero-Knowledge Web Push API (/v1/api/push)", () => {
  it("reports VAPID capability status cleanly on GET /vapid-public-key", async () => {
    const res = await testRequest("/v1/api/push/vapid-public-key");
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(typeof json.data.enabled).toBe("boolean");
  });

  it("subscribes, rejects unauthorized unsubscribes, and removes subscription when signed by owner", async () => {
    const bob = generateIdentityKeypair();
    const attacker = generateIdentityKeypair();
    const bobHash = await computePubKeyHash(bob.publicKey);
    const attackerHash = await computePubKeyHash(attacker.publicKey);
    const endpoint = `https://push.example.test/wp/${bobHash.slice(0, 12)}`;
    const ts = Date.now();

    const subSig = sign({
      identityPriv: bob.privateKey,
      message: Uint8Array.from(
        utf8.encode(SignedAuthMessages.subscribePush(bobHash, endpoint, ts))
      ),
    });

    const subRes = await testRequest("/v1/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(bob.publicKey),
        endpoint,
        keys: {
          p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg",
          auth: "tBHItJI5svbpez7KI4CCXg",
        },
        timestamp: ts,
        signatureHex: bytesToHex(subSig),
      }),
    });
    expect(subRes.status).toBe(201);
    const subJson = await subRes.json();
    expect(subJson.data.pubKeyHash).toBe(bobHash);

    const [row] = await db`
      SELECT pub_key_hash, endpoint FROM push_subscriptions WHERE endpoint = ${endpoint}
    `;
    expect(row?.pub_key_hash).toBe(bobHash);

    // Another identity signing its own unsubscribe request cannot delete Bob's endpoint (404)
    const attackerSig = sign({
      identityPriv: attacker.privateKey,
      message: Uint8Array.from(
        utf8.encode(
          SignedAuthMessages.unsubscribePush(attackerHash, endpoint, ts)
        )
      ),
    });
    const wrongOwnerRes = await testRequest("/v1/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(attacker.publicKey),
        endpoint,
        timestamp: ts,
        signatureHex: bytesToHex(attackerSig),
      }),
    });
    expect(wrongOwnerRes.status).toBe(404);

    // Tampered signature is rejected (401)
    const spoofRes = await testRequest("/v1/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(bob.publicKey),
        endpoint,
        timestamp: ts,
        signatureHex: bytesToHex(attackerSig),
      }),
    });
    expect(spoofRes.status).toBe(401);

    // Genuine owner unsubscribes cleanly
    const unsubSig = sign({
      identityPriv: bob.privateKey,
      message: Uint8Array.from(
        utf8.encode(SignedAuthMessages.unsubscribePush(bobHash, endpoint, ts))
      ),
    });
    const unsubRes = await testRequest("/v1/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(bob.publicKey),
        endpoint,
        timestamp: ts,
        signatureHex: bytesToHex(unsubSig),
      }),
    });
    expect(unsubRes.status).toBe(200);

    const rowsAfter = await db`
      SELECT id FROM push_subscriptions WHERE endpoint = ${endpoint}
    `;
    expect(rowsAfter).toHaveLength(0);
  });
});
