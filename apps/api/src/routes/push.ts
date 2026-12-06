import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { RateLimitAction } from "@toku/redis";
import { config } from "../config";
import { rateLimit } from "../middleware";
import {
  subscribePushSchema,
  unsubscribePushSchema,
} from "../schemas/pushSchema";
import {
  subscribeDevicePush,
  unsubscribeDevicePush,
} from "../services/pushService";
import type { AppEnv } from "../types";

export const pushRoutes = new Hono<AppEnv>()
  .get("/vapid-public-key", c => {
    const publicKey = config.VAPID_PUBLIC_KEY ?? null;

    return c.json(
      {
        success: true,
        data: {
          enabled: Boolean(publicKey),
          publicKey,
        },
      },
      200
    );
  })
  .post(
    "/subscribe",
    rateLimit({
      action: RateLimitAction.PUSH_SUBSCRIBE,
      limit: 15,
      windowMs: 60_000,
    }),
    zValidator("json", subscribePushSchema),
    async c => {
      const body = c.req.valid("json");
      const userAgent = c.req.header("user-agent");
      const subscription = await subscribeDevicePush(body, userAgent);

      return c.json(
        {
          success: true,
          data: subscription,
        },
        201
      );
    }
  )
  .delete(
    "/subscribe",
    rateLimit({
      action: RateLimitAction.PUSH_SUBSCRIBE,
      limit: 15,
      windowMs: 60_000,
    }),
    zValidator("json", unsubscribePushSchema),
    async c => {
      const body = c.req.valid("json");
      await unsubscribeDevicePush(body);

      return c.json(
        {
          success: true,
          message: "Push subscription removed",
        },
        200
      );
    }
  );
