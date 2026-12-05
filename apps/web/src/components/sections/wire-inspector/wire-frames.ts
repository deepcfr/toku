import { encode, MessageType, SIZES } from "@toku/protocol";

export type InspectOpcode = "chat" | "key" | "ack" | "join";

export type ByteSpanKind =
  "magic" | "type" | "header" | "iv" | "crypto" | "burn";

export type ByteSpan = {
  id: string;
  label: string;
  kind: ByteSpanKind;
  start: number;
  end: number; // exclusive
};

export type BuiltFrame = {
  bytes: Uint8Array;
  spans: ByteSpan[];
  summary: string;
};

const utf8 = new TextEncoder();

function deterministicBytes(length: number, seed: number): Uint8Array {
  const out = new Uint8Array(length);
  let x = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < length; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out[i] = (x >>> 24) & 0xff;
  }
  return out;
}

/** Encodes a real @toku/protocol binary frame and maps its exact byte spans. */
export function buildProtocolFrame({
  opcode,
  plaintext,
  burn,
  ivSeed,
}: {
  opcode: InspectOpcode;
  plaintext: string;
  burn: boolean;
  ivSeed: number;
}): BuiltFrame {
  if (opcode === "chat") {
    const roomToken = "rm_7f2a";
    const from = "vutu";
    const plainBytes = utf8.encode(plaintext || " ");
    const iv = deterministicBytes(SIZES.IV, ivSeed);
    // Simulated AES-GCM payload = plaintext length + 16-byte authentication tag
    const cipherText = deterministicBytes(
      plainBytes.length + SIZES.AUTH_TAG,
      ivSeed + 71
    );

    const bytes = encode({
      type: MessageType.CHAT_MESSAGE,
      roomToken,
      from,
      msgId: 42,
      timestamp: 1733420000000n,
      iv,
      cipherText,
      burn,
    });

    const roomLen = utf8.encode(roomToken).length;
    const fromLen = utf8.encode(from).length;
    const headerEnd =
      2 +
      SIZES.ROOM_LEN +
      roomLen +
      SIZES.FROM_LEN +
      fromLen +
      SIZES.MSG_ID +
      SIZES.TIMESTAMP;
    const ivEnd = headerEnd + SIZES.IV;
    const cryptoEnd = ivEnd + SIZES.CT_LEN + cipherText.length;

    return {
      bytes,
      summary: `${plainBytes.length}B text + 16B auth tag`,
      spans: [
        { id: "magic", label: "0xaa Magic", kind: "magic", start: 0, end: 1 },
        { id: "type", label: "0x03 Type", kind: "type", start: 1, end: 2 },
        {
          id: "header",
          label: "Room + Meta",
          kind: "header",
          start: 2,
          end: headerEnd,
        },
        {
          id: "iv",
          label: "12B IV",
          kind: "iv",
          start: headerEnd,
          end: ivEnd,
        },
        {
          id: "crypto",
          label: "Cipher + Tag",
          kind: "crypto",
          start: ivEnd,
          end: cryptoEnd,
        },
        {
          id: "burn",
          label: burn ? "Burn: 1" : "Burn: 0",
          kind: "burn",
          start: cryptoEnd,
          end: cryptoEnd + SIZES.BURN,
        },
      ],
    };
  }

  if (opcode === "key") {
    const roomToken = "dm_8f2a";
    const from = "deep";
    const publicKey = deterministicBytes(SIZES.PUBKEY, ivSeed + 19);
    const bytes = encode({
      type: MessageType.KEY_EXCHANGE,
      roomToken,
      from,
      publicKey,
    });

    const headerEnd =
      2 +
      SIZES.ROOM_LEN +
      utf8.encode(roomToken).length +
      SIZES.FROM_LEN +
      utf8.encode(from).length;

    return {
      bytes,
      summary: "32B X25519 public key",
      spans: [
        { id: "magic", label: "0xaa Magic", kind: "magic", start: 0, end: 1 },
        { id: "type", label: "0x04 Type", kind: "type", start: 1, end: 2 },
        {
          id: "header",
          label: "Room + Sender",
          kind: "header",
          start: 2,
          end: headerEnd,
        },
        {
          id: "crypto",
          label: "32B PubKey",
          kind: "crypto",
          start: headerEnd,
          end: headerEnd + SIZES.PUBKEY,
        },
      ],
    };
  }

  if (opcode === "ack") {
    const roomToken = "rm_7f2a";
    const from = "deep";
    const bytes = encode({
      type: MessageType.DELIVERY_ACK,
      roomToken,
      from,
      msgId: 42,
    });

    const headerEnd =
      2 +
      SIZES.ROOM_LEN +
      utf8.encode(roomToken).length +
      SIZES.FROM_LEN +
      utf8.encode(from).length;

    return {
      bytes,
      summary: "O(1) Redis HDEL eviction",
      spans: [
        { id: "magic", label: "0xaa Magic", kind: "magic", start: 0, end: 1 },
        { id: "type", label: "0x05 Type", kind: "type", start: 1, end: 2 },
        {
          id: "header",
          label: "Room + Peer",
          kind: "header",
          start: 2,
          end: headerEnd,
        },
        {
          id: "iv",
          label: "2B MsgId",
          kind: "iv",
          start: headerEnd,
          end: headerEnd + SIZES.MSG_ID,
        },
      ],
    };
  }

  const roomToken = "rm_7f2a";
  const publicKey = deterministicBytes(SIZES.PUBKEY, ivSeed + 33);
  const passwordHash = deterministicBytes(SIZES.HASH, ivSeed + 97);
  const bytes = encode({
    type: MessageType.JOIN_ROOM,
    roomToken,
    publicKey,
    passwordHash,
  });

  const roomEnd = 2 + SIZES.ROOM_LEN + utf8.encode(roomToken).length;
  const pubEnd = roomEnd + SIZES.PUBKEY;

  return {
    bytes,
    summary: "32B key + 32B pass hash",
    spans: [
      { id: "magic", label: "0xaa Magic", kind: "magic", start: 0, end: 1 },
      { id: "type", label: "0x01 Type", kind: "type", start: 1, end: 2 },
      {
        id: "header",
        label: "Room Token",
        kind: "header",
        start: 2,
        end: roomEnd,
      },
      {
        id: "iv",
        label: "32B PubKey",
        kind: "iv",
        start: roomEnd,
        end: pubEnd,
      },
      {
        id: "crypto",
        label: "32B Hash",
        kind: "crypto",
        start: pubEnd,
        end: pubEnd + SIZES.HASH,
      },
    ],
  };
}

export function formatHexGrid(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join(" ");
}
