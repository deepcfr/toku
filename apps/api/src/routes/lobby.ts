import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { RateLimitAction } from "@toku/redis";
import { parseSignedHeaders } from "../lib/signedAuth";
import { rateLimit } from "../middleware";
import {
  lobbyListQuerySchema,
  lobbyMatchSchema,
  lobbyPeerSchema,
  lobbyRoomPublishSchema,
  lobbyRoomTokenParamsSchema,
} from "../schemas/lobbySchema";
import {
  cancelQuickDmMatch,
  listOpenLobby,
  publishPublicLobbyRoom,
  requestQuickDmMatch,
  setLobbyPeerPresence,
  unpublishPublicLobbyRoom,
} from "../services/lobbyService";
import type { AppEnv } from "../types";

export const lobbyRoutes = new Hono<AppEnv>()
  .get("/", zValidator("query", lobbyListQuerySchema), async c => {
    const { limit } = c.req.valid("query");
    const data = await listOpenLobby(limit ?? 30);

    return c.json(
      {
        success: true,
        data,
      },
      200
    );
  })
  .put(
    "/presence",
    rateLimit({
      action: RateLimitAction.LOBBY_WRITE,
      limit: 30,
      windowMs: 60_000,
    }),
    zValidator("json", lobbyPeerSchema),
    async c => {
      const body = c.req.valid("json");
      const data = await setLobbyPeerPresence(body);

      return c.json(
        {
          success: true,
          data,
        },
        200
      );
    }
  )
  .post(
    "/match",
    rateLimit({
      action: RateLimitAction.LOBBY_MATCH,
      limit: 20,
      windowMs: 60_000,
    }),
    zValidator("json", lobbyMatchSchema),
    async c => {
      const body = c.req.valid("json");
      const data = await requestQuickDmMatch(body);

      return c.json(
        {
          success: true,
          data,
        },
        200
      );
    }
  )
  .delete("/match", async c => {
    const auth = parseSignedHeaders(c.req);
    await cancelQuickDmMatch(auth);

    return c.json(
      {
        success: true,
        message: "Removed from matchmaking queue",
      },
      200
    );
  })
  .post(
    "/rooms",
    rateLimit({
      action: RateLimitAction.LOBBY_WRITE,
      limit: 15,
      windowMs: 60_000,
    }),
    zValidator("json", lobbyRoomPublishSchema),
    async c => {
      const body = c.req.valid("json");
      const data = await publishPublicLobbyRoom(body);

      return c.json(
        {
          success: true,
          data,
        },
        201
      );
    }
  )
  .delete(
    "/rooms/:token",
    zValidator("param", lobbyRoomTokenParamsSchema),
    async c => {
      const { token } = c.req.valid("param");
      const auth = parseSignedHeaders(c.req);
      const creatorKey = c.req.header("x-creator-key");

      await unpublishPublicLobbyRoom({ roomToken: token, creatorKey, auth });

      return c.json(
        {
          success: true,
          message: "Room removed from Open Lobby",
        },
        200
      );
    }
  );
