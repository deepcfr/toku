import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { RateLimitAction } from "@toku/redis";
import { parseSignedHeaders } from "../lib/signedAuth";
import { getClientIp, rateLimit } from "../middleware";
import {
  burnMessageParamsSchema,
  createRoomSchema,
  joinRoomSchema,
  leaveRoomSchema,
  purgeRoomSchema,
  roomTokenParamsSchema,
  verifyPasswordSchema,
} from "../schemas/roomSchema";
import { setUserOffline } from "../services/presenceService";
import {
  burnRoomMessage,
  createRoom,
  getRoomKeyring,
  getRoomMetadata,
  joinRoom,
  leaveRoom,
  purgeRoom,
  verifyPassword,
} from "../services/roomService";
import type { AppEnv } from "../types";
import { broadcastRoomState, connectionRegistry, wsRoutes } from "../ws";

export const roomRoutes = new Hono<AppEnv>()
  // create a room
  .post(
    "/",
    rateLimit({ action: "room_create", limit: 10, windowMs: 60_000 }),
    zValidator("json", createRoomSchema),
    async c => {
      const body = c.req.valid("json");
      const room = await createRoom(body);

      return c.json(
        {
          success: true,
          data: room,
        },
        201
      );
    }
  )
  // get room metadata
  .get("/:token", zValidator("param", roomTokenParamsSchema), async c => {
    const { token } = c.req.valid("param");
    const metadata = await getRoomMetadata(token);

    return c.json(
      {
        success: true,
        data: metadata,
      },
      200
    );
  })
  // verify password proof
  .post(
    "/:token/verify",
    rateLimit({
      action: "verify_password",
      limit: 5,
      windowMs: 60_000,
      key: c => `${getClientIp(c)}:${c.req.param("token")}`,
    }),
    zValidator("param", roomTokenParamsSchema),
    zValidator("json", verifyPasswordSchema),
    async c => {
      const { token } = c.req.valid("param");
      const { passwordProof } = c.req.valid("json");

      await verifyPassword({ token, passwordProof });

      return c.json(
        {
          success: true,
          verified: true,
        },
        200
      );
    }
  )
  // delete room
  .delete(
    "/:token",
    zValidator("param", roomTokenParamsSchema),
    zValidator("json", purgeRoomSchema),
    async c => {
      const { token } = c.req.valid("param");
      const body = c.req.valid("json");
      const creatorKey = c.req.header("x-creator-key") ?? body?.creatorKey;
      const passwordProof = body?.passwordProof;

      await purgeRoom({ token, creatorKey, passwordProof });
      connectionRegistry.closeRoom(token, 4410, "Room purged");

      return c.json(
        {
          success: true,
          message: "Room purged successfully",
        },
        200
      );
    }
  )
  // verify password proof, join room keyring atomically, and return peer public keys
  .post(
    "/:token/join",
    rateLimit({
      action: RateLimitAction.ROOM_JOIN,
      limit: 15,
      windowMs: 60_000,
      key: c => `${getClientIp(c)}:${c.req.param("token") ?? ""}`,
    }),
    zValidator("param", roomTokenParamsSchema),
    zValidator("json", joinRoomSchema),
    async c => {
      const { token } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await joinRoom(token, body);

      if (connectionRegistry.hasRoom(token)) {
        void broadcastRoomState(token);
      }

      return c.json(
        {
          success: true,
          data: result,
        },
        200
      );
    }
  )
  // read current member public keyring (signed room member only)
  .get("/:token/keys", zValidator("param", roomTokenParamsSchema), async c => {
    const { token } = c.req.valid("param");
    const auth = parseSignedHeaders(c.req);
    const result = await getRoomKeyring({
      token,
      identityPubHex: auth.pubHex,
      timestamp: auth.timestamp,
      signatureHex: auth.sigHex,
    });

    return c.json(
      {
        success: true,
        data: result,
      },
      200
    );
  })
  // leave room cleanly
  .post(
    "/:token/leave",
    zValidator("param", roomTokenParamsSchema),
    zValidator("json", leaveRoomSchema),
    async c => {
      const { token } = c.req.valid("param");
      const body = c.req.valid("json");
      const pubKeyHash = await leaveRoom(token, body);

      const sock = connectionRegistry.getSocket(token, pubKeyHash);
      if (sock) {
        try {
          sock.close(1000, "Left room");
        } catch {
          // Ignore close errors
        }
        connectionRegistry.unregister(token, pubKeyHash);
      }
      await setUserOffline({ roomToken: token, pubKeyHash });
      if (connectionRegistry.hasRoom(token)) {
        void broadcastRoomState(token);
      }

      return c.json(
        {
          success: true,
          message: "Left room",
        },
        200
      );
    }
  )
  // delete burned message ciphertext from relay database & offline queues
  .delete(
    "/:token/messages/:msgId",
    zValidator("param", burnMessageParamsSchema),
    async c => {
      const { token, msgId } = c.req.valid("param");
      const auth = parseSignedHeaders(c.req);
      const result = await burnRoomMessage({
        token,
        msgId,
        identityPubHex: auth.pubHex,
        timestamp: auth.timestamp,
        signatureHex: auth.sigHex,
      });

      return c.json(
        {
          success: true,
          data: result,
        },
        200
      );
    }
  )
  // real-time websocket gateway
  .route("/", wsRoutes);
