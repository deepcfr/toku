import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { RateLimitAction } from "@toku/redis";
import { parseSignedHeaders } from "../lib/signedAuth";
import { rateLimit } from "../middleware";
import { claimHandleSchema, handleParamsSchema } from "../schemas/inboxSchema";
import { pubKeyHashParamsSchema } from "../schemas/inviteSchema";
import {
  claimSignedHandle,
  lookupHandleByIdentity,
  lookupPublicHandle,
  releaseSignedHandle,
} from "../services/inboxService";
import type { AppEnv } from "../types";

export const handleRoutes = new Hono<AppEnv>()
  .put(
    "/",
    rateLimit({
      action: RateLimitAction.HANDLE_CLAIM,
      limit: 10,
      windowMs: 60_000,
    }),
    zValidator("json", claimHandleSchema),
    async c => {
      const body = c.req.valid("json");
      const record = await claimSignedHandle(body);

      return c.json(
        {
          success: true,
          data: record,
        },
        200
      );
    }
  )
  .get(
    "/by-identity/:pubKeyHash",
    zValidator("param", pubKeyHashParamsSchema),
    async c => {
      const { pubKeyHash } = c.req.valid("param");
      const record = await lookupHandleByIdentity(pubKeyHash);

      return c.json(
        {
          success: true,
          data: record,
        },
        200
      );
    }
  )
  .get("/:handle", zValidator("param", handleParamsSchema), async c => {
    const { handle } = c.req.valid("param");
    const record = await lookupPublicHandle(handle);

    return c.json(
      {
        success: true,
        data: record,
      },
      200
    );
  })
  .delete(
    "/:handle",
    rateLimit({
      action: RateLimitAction.HANDLE_CLAIM,
      limit: 10,
      windowMs: 60_000,
    }),
    zValidator("param", handleParamsSchema),
    async c => {
      const { handle } = c.req.valid("param");
      const auth = parseSignedHeaders(c.req);
      await releaseSignedHandle({
        handle,
        identityPubHex: auth.pubHex,
        timestamp: auth.timestamp,
        signatureHex: auth.sigHex,
      });

      return c.json(
        {
          success: true,
          message: "Handle released",
        },
        200
      );
    }
  );
