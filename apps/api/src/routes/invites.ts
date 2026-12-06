import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { RateLimitAction } from "@toku/redis";
import { UnauthorizedError } from "../lib/errors";
import { rateLimit } from "../middleware";
import {
  claimPairingSchema,
  createPairingSchema,
  inviteIdParamsSchema,
  sendDirectInviteSchema,
  signedAuthHeadersSchema,
} from "../schemas/inviteSchema";
import {
  ackDirectInvite,
  claimPairingDrop,
  createPairingDrop,
  listDirectInvites,
  sendDirectInvite,
} from "../services/inviteService";
import type { AppEnv } from "../types";

function parseSignedHeaders(req: {
  header: (name: string) => string | undefined;
}) {
  const parsed = signedAuthHeadersSchema.safeParse({
    pubHex: req.header("x-toku-pub"),
    timestamp: req.header("x-toku-ts"),
    sigHex: req.header("x-toku-sig"),
  });

  if (!parsed.success) {
    throw new UnauthorizedError(
      "Missing or invalid x-toku-pub / x-toku-ts / x-toku-sig headers"
    );
  }

  return parsed.data;
}

export const inviteRoutes = new Hono<AppEnv>()
  .post(
    "/pairing",
    rateLimit({
      action: RateLimitAction.PAIRING_CREATE,
      limit: 10,
      windowMs: 60_000,
    }),
    zValidator("json", createPairingSchema),
    async c => {
      const body = c.req.valid("json");
      const data = await createPairingDrop(body);

      return c.json(
        {
          success: true,
          data,
        },
        201
      );
    }
  )
  .post(
    "/pairing/claim",
    rateLimit({
      action: RateLimitAction.PAIRING_CLAIM,
      limit: 5,
      windowMs: 60_000,
    }),
    zValidator("json", claimPairingSchema),
    async c => {
      const { lookupHash } = c.req.valid("json");
      const data = await claimPairingDrop(lookupHash);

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
    "/direct",
    rateLimit({
      action: RateLimitAction.INVITE_SEND,
      limit: 15,
      windowMs: 60_000,
    }),
    zValidator("json", sendDirectInviteSchema),
    async c => {
      const body = c.req.valid("json");
      const data = await sendDirectInvite(body);

      return c.json(
        {
          success: true,
          data,
        },
        201
      );
    }
  )
  .get(
    "/direct",
    rateLimit({
      action: RateLimitAction.INVITE_LIST,
      limit: 30,
      windowMs: 60_000,
    }),
    async c => {
      const auth = parseSignedHeaders(c.req);
      const invites = await listDirectInvites(auth);

      return c.json(
        {
          success: true,
          data: { invites },
        },
        200
      );
    }
  )
  .delete(
    "/direct/:inviteId",
    zValidator("param", inviteIdParamsSchema),
    async c => {
      const { inviteId } = c.req.valid("param");
      const auth = parseSignedHeaders(c.req);
      await ackDirectInvite({ inviteId, ...auth });

      return c.json(
        {
          success: true,
          message: "Invite acknowledged",
        },
        200
      );
    }
  );
