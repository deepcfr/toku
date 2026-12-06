import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";
import { databaseUrlSchema, nodeEnvSchema, redisUrlSchema } from "./shared";

// bullmq worker — standalone process, shares redis with server
export const workerEnv = createEnv({
  server: {
    NODE_ENV: nodeEnvSchema,
    REDIS_URL: redisUrlSchema,
    DATABASE_URL: databaseUrlSchema,
    WORKER_CONCURRENCY: z.coerce.number().int().positive().default(10),
    VAPID_PUBLIC_KEY: z.string().min(1).optional(),
    VAPID_PRIVATE_KEY: z.string().min(1).optional(),
    VAPID_SUBJECT: z.string().min(1).default("mailto:push@trytoku.xyz"),
  },
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    REDIS_URL: process.env.REDIS_URL,
    DATABASE_URL: process.env.DATABASE_URL,
    WORKER_CONCURRENCY: process.env.WORKER_CONCURRENCY,
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
  },
  emptyStringAsUndefined: true,
  skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
});
