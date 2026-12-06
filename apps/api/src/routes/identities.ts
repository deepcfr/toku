import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { RateLimitAction } from "@toku/redis";
import { rateLimit } from "../middleware";
import {
  pubKeyHashParamsSchema,
  registerIdentitySchema,
} from "../schemas/inviteSchema";
import {
  getPeerIdentity,
  registerPeerIdentity,
} from "../services/inviteService";
import type { AppEnv } from "../types";

export const identityRoutes = new Hono<AppEnv>()
  .post(
    "/",
    rateLimit({
      action: RateLimitAction.IDENTITY_REGISTER,
      limit: 15,
      windowMs: 60_000,
    }),
    zValidator("json", registerIdentitySchema),
    async c => {
      const body = c.req.valid("json");
      const record = await registerPeerIdentity(body);

      return c.json(
        {
          success: true,
          data: record,
        },
        201
      );
    }
  )
  .get("/:pubKeyHash", zValidator("param", pubKeyHashParamsSchema), async c => {
    const { pubKeyHash } = c.req.valid("param");
    const record = await getPeerIdentity(pubKeyHash);

    return c.json(
      {
        success: true,
        data: record,
      },
      200
    );
  });
