import { describe, expect, it } from "bun:test";
import {
  createRoomSchema,
  MAX_ROOM_DURATION_SECONDS,
  MIN_ROOM_DURATION_SECONDS,
} from "../src/schemas/roomSchema";

describe("createRoomSchema lifecycle validation", () => {
  it("accepts group rooms from 60s up to 7 days (604800s)", () => {
    const minRes = createRoomSchema.safeParse({
      durationSeconds: MIN_ROOM_DURATION_SECONDS,
      passwordHash: "hash_min",
      isDm: false,
    });
    expect(minRes.success).toBe(true);

    const maxRes = createRoomSchema.safeParse({
      durationSeconds: MAX_ROOM_DURATION_SECONDS,
      passwordHash: "hash_7d",
      isDm: false,
    });
    expect(maxRes.success).toBe(true);
    expect(MAX_ROOM_DURATION_SECONDS).toBe(604_800);
  });

  it("rejects group rooms below 60s, above 7d, or without durationSeconds", () => {
    const tooShort = createRoomSchema.safeParse({
      durationSeconds: 30,
      passwordHash: "hash_short",
    });
    expect(tooShort.success).toBe(false);

    const tooLong = createRoomSchema.safeParse({
      durationSeconds: MAX_ROOM_DURATION_SECONDS + 1,
      passwordHash: "hash_long",
    });
    expect(tooLong.success).toBe(false);

    const missingDuration = createRoomSchema.safeParse({
      passwordHash: "hash_missing_dur",
      isDm: false,
    });
    expect(missingDuration.success).toBe(false);
  });

  it("allows long-lived 1:1 DMs without durationSeconds", () => {
    const dmRes = createRoomSchema.safeParse({
      passwordHash: "hash_dm",
      isDm: true,
    });
    expect(dmRes.success).toBe(true);
  });
});
