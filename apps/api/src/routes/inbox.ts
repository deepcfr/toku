import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { RateLimitAction } from "@toku/redis";
import { parseSignedHeaders } from "../lib/signedAuth";
import { getClientIp, rateLimit } from "../middleware";
import {
  ackInboxQuestionsSchema,
  ackInboxRepliesSchema,
  blockSenderSchema,
  handleParamsSchema,
  listQuestionsQuerySchema,
  replyPubKeyHashParamsSchema,
  sendInboxReplySchema,
  submitInboxQuestionSchema,
} from "../schemas/inboxSchema";
import {
  ackOwnerInboxQuestions,
  ackVisitorInboxReplies,
  blockInboxSender,
  issueInboxPowChallenge,
  listInboxBlocklist,
  listOwnerInboxQuestions,
  listVisitorInboxReplies,
  sendAnonymousInboxReply,
  submitAnonymousQuestion,
  unblockInboxSender,
} from "../services/inboxService";
import type { AppEnv } from "../types";

export const inboxRoutes = new Hono<AppEnv>()
  .get(
    "/:handle/challenge",
    rateLimit({
      action: RateLimitAction.INBOX_CHALLENGE,
      limit: 20,
      windowMs: 60_000,
    }),
    zValidator("param", handleParamsSchema),
    async c => {
      const { handle } = c.req.valid("param");
      const challenge = await issueInboxPowChallenge(handle);

      return c.json(
        {
          success: true,
          data: challenge,
        },
        200
      );
    }
  )
  .post(
    "/:handle/questions",
    rateLimit({
      action: RateLimitAction.INBOX_SUBMIT_IP,
      limit: 10,
      windowMs: 60_000,
    }),
    rateLimit({
      action: RateLimitAction.INBOX_SUBMIT_HANDLE,
      limit: 30,
      windowMs: 60_000,
      key: c => (c.req.param("handle") ?? "").replace(/^@+/, "").toLowerCase(),
    }),
    zValidator("param", handleParamsSchema),
    zValidator("json", submitInboxQuestionSchema),
    async c => {
      const { handle } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await submitAnonymousQuestion({
        handle,
        body,
        clientIp: getClientIp(c),
      });

      return c.json(
        {
          success: true,
          data: result,
        },
        201
      );
    }
  )
  .get(
    "/:handle/questions",
    rateLimit({
      action: RateLimitAction.INBOX_OWNER,
      limit: 30,
      windowMs: 60_000,
    }),
    zValidator("param", handleParamsSchema),
    zValidator("query", listQuestionsQuerySchema),
    async c => {
      const { handle } = c.req.valid("param");
      const { sweep } = c.req.valid("query");
      const auth = parseSignedHeaders(c.req);
      const questions = await listOwnerInboxQuestions({
        handle,
        identityPubHex: auth.pubHex,
        timestamp: auth.timestamp,
        signatureHex: auth.sigHex,
        sweep,
      });

      return c.json(
        {
          success: true,
          data: questions,
        },
        200
      );
    }
  )
  .post(
    "/:handle/questions/ack",
    rateLimit({
      action: RateLimitAction.INBOX_OWNER,
      limit: 30,
      windowMs: 60_000,
    }),
    zValidator("param", handleParamsSchema),
    zValidator("json", ackInboxQuestionsSchema),
    async c => {
      const { handle } = c.req.valid("param");
      const body = c.req.valid("json");
      const removed = await ackOwnerInboxQuestions({ handle, body });

      return c.json(
        {
          success: true,
          data: { removed },
        },
        200
      );
    }
  )
  .get(
    "/:handle/blocked",
    rateLimit({
      action: RateLimitAction.INBOX_OWNER,
      limit: 30,
      windowMs: 60_000,
    }),
    zValidator("param", handleParamsSchema),
    async c => {
      const { handle } = c.req.valid("param");
      const auth = parseSignedHeaders(c.req);
      const blocked = await listInboxBlocklist({
        handle,
        identityPubHex: auth.pubHex,
        timestamp: auth.timestamp,
        signatureHex: auth.sigHex,
      });

      return c.json(
        {
          success: true,
          data: blocked,
        },
        200
      );
    }
  )
  .post(
    "/:handle/block",
    rateLimit({
      action: RateLimitAction.INBOX_OWNER,
      limit: 30,
      windowMs: 60_000,
    }),
    zValidator("param", handleParamsSchema),
    zValidator("json", blockSenderSchema),
    async c => {
      const { handle } = c.req.valid("param");
      const body = c.req.valid("json");
      await blockInboxSender({ handle, body });

      return c.json(
        {
          success: true,
          message: "Sender blocked",
        },
        200
      );
    }
  )
  .delete(
    "/:handle/block",
    rateLimit({
      action: RateLimitAction.INBOX_OWNER,
      limit: 30,
      windowMs: 60_000,
    }),
    zValidator("param", handleParamsSchema),
    zValidator("json", blockSenderSchema),
    async c => {
      const { handle } = c.req.valid("param");
      const body = c.req.valid("json");
      const removed = await unblockInboxSender({ handle, body });

      return c.json(
        {
          success: true,
          data: { removed },
        },
        200
      );
    }
  )
  .post(
    "/:handle/reply",
    rateLimit({
      action: RateLimitAction.INBOX_REPLY,
      limit: 20,
      windowMs: 60_000,
    }),
    zValidator("param", handleParamsSchema),
    zValidator("json", sendInboxReplySchema),
    async c => {
      const { handle } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await sendAnonymousInboxReply({ handle, body });

      return c.json(
        {
          success: true,
          data: result,
        },
        201
      );
    }
  )
  .get(
    "/replies/:replyPubKeyHash",
    rateLimit({
      action: RateLimitAction.INBOX_OWNER,
      limit: 30,
      windowMs: 60_000,
    }),
    zValidator("param", replyPubKeyHashParamsSchema),
    zValidator("query", listQuestionsQuerySchema),
    async c => {
      const { replyPubKeyHash } = c.req.valid("param");
      const { sweep } = c.req.valid("query");
      const auth = parseSignedHeaders(c.req);
      const replies = await listVisitorInboxReplies({
        replyPubKeyHash,
        identityPubHex: auth.pubHex,
        timestamp: auth.timestamp,
        signatureHex: auth.sigHex,
        sweep,
      });

      return c.json(
        {
          success: true,
          data: replies,
        },
        200
      );
    }
  )
  .post(
    "/replies/:replyPubKeyHash/ack",
    rateLimit({
      action: RateLimitAction.INBOX_OWNER,
      limit: 30,
      windowMs: 60_000,
    }),
    zValidator("param", replyPubKeyHashParamsSchema),
    zValidator("json", ackInboxRepliesSchema),
    async c => {
      const { replyPubKeyHash } = c.req.valid("param");
      const body = c.req.valid("json");
      const removed = await ackVisitorInboxReplies({ replyPubKeyHash, body });

      return c.json(
        {
          success: true,
          data: { removed },
        },
        200
      );
    }
  );
