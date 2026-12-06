import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { RateLimitAction } from "@toku/redis";
import { parseSignedHeaders } from "../lib/signedAuth";
import { rateLimit } from "../middleware";
import {
  presenceHeartbeatSchema,
  presenceQuerySchema,
} from "../schemas/presenceSchema";
import {
  goOfflineUserPresence,
  heartbeatUserPresence,
  queryDashboardPresence,
} from "../services/presenceService";
import type { AppEnv } from "../types";

export const presenceRoutes = new Hono<AppEnv>()
  .put(
    "/heartbeat",
    rateLimit({
      action: RateLimitAction.PRESENCE_HEARTBEAT,
      limit: 60,
      windowMs: 60_000,
    }),
    zValidator("json", presenceHeartbeatSchema),
    async c => {
      const body = c.req.valid("json");
      const data = await heartbeatUserPresence(body);

      return c.json(
        {
          success: true,
          data,
        },
        200
      );
    }
  )
  .delete(
    "/heartbeat",
    rateLimit({
      action: RateLimitAction.PRESENCE_HEARTBEAT,
      limit: 30,
      windowMs: 60_000,
    }),
    async c => {
      const auth = parseSignedHeaders(c.req);
      await goOfflineUserPresence(auth);

      return c.json(
        {
          success: true,
          message: "Presence cleared",
        },
        200
      );
    }
  )
  .post(
    "/query",
    rateLimit({
      action: RateLimitAction.PRESENCE_QUERY,
      limit: 60,
      windowMs: 60_000,
    }),
    zValidator("json", presenceQuerySchema),
    async c => {
      const body = c.req.valid("json");
      const data = await queryDashboardPresence(body);

      return c.json(
        {
          success: true,
          data,
        },
        200
      );
    }
  );
