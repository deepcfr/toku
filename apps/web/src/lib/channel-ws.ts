import { bytesToHex, hexToBytes } from "@toku/crypto";
import {
  decode,
  encode,
  ErrorCode,
  MessageType,
  type ChatMessage,
} from "@toku/protocol";

export type ChannelSocketStatus =
  "connecting" | "connected" | "reconnecting" | "closed" | "purged";

export interface ChannelSocketCallbacks {
  onStatusChange: (status: ChannelSocketStatus, reason?: string) => void;
  onRoomState: (onlineMemberHashes: string[]) => void;
  onChatMessage: (msg: ChatMessage) => void;
  onKeyExchange: (fromHash: string, xPubHex: string) => void;
  onDeliveryAck: (fromHash: string, msgId: number) => void;
  onProtocolError: (code: ErrorCode, message: string) => void;
}

export interface ChannelSocketOptions {
  roomToken: string;
  pubKeyHash: string;
  xPubHex: string;
  passwordHashHex: string;
  initialGhost: boolean;
  callbacks: ChannelSocketCallbacks;
}

const PROTOCOL_ERROR_LABELS: Record<ErrorCode, string> = {
  [ErrorCode.RATE_LIMITED]: "Rate limit exceeded. Slow down briefly.",
  [ErrorCode.ROOM_NOT_FOUND]: "Channel does not exist or has expired.",
  [ErrorCode.ROOM_FULL]: "Channel has reached maximum capacity.",
  [ErrorCode.WRONG_PASSWORD]: "Incorrect passphrase or invite secret.",
  [ErrorCode.BANNED]: "Sender key blocked by relay protection.",
  [ErrorCode.INVALID_FRAME]: "Malformed binary protocol frame.",
  [ErrorCode.MALFORMED_CRYPTO]: "Corrupted encrypted frame rejected.",
};

function resolveWsUrl(
  roomToken: string,
  pubKeyHash: string,
  ghost: boolean
): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const params = new URLSearchParams({
    pubKeyHash,
    ghost: ghost ? "1" : "0",
  });
  return `${proto}//${window.location.host}/v1/api/rooms/${encodeURIComponent(roomToken)}/ws?${params.toString()}`;
}

function toSendableBuffer(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(bytes);
}

/** Stateful 0xaa binary WebSocket client with auto-reconnect, heartbeats, and frame dispatch. */
export class ChannelSocketClient {
  private ws: WebSocket | null = null;
  private disposed = false;
  private ghost: boolean;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;

  constructor(private readonly options: ChannelSocketOptions) {
    this.ghost = options.initialGhost;
  }

  connect(): void {
    if (this.disposed) return;
    this.clearTimers();

    const isRetry = this.reconnectAttempts > 0;
    this.options.callbacks.onStatusChange(
      isRetry ? "reconnecting" : "connecting"
    );

    const url = resolveWsUrl(
      this.options.roomToken,
      this.options.pubKeyHash,
      this.ghost
    );
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    this.ws = socket;

    socket.onopen = () => {
      if (this.disposed || this.ws !== socket) return;
      this.reconnectAttempts = 0;
      this.options.callbacks.onStatusChange("connected");

      this.sendBinary(
        encode({
          type: MessageType.JOIN_ROOM,
          roomToken: this.options.roomToken,
          publicKey: hexToBytes(this.options.xPubHex),
          passwordHash: hexToBytes(this.options.passwordHashHex),
        })
      );

      this.sendKeyExchange();
      this.sendPresencePing(this.ghost);

      this.heartbeatTimer = window.setInterval(() => {
        this.sendPresencePing(this.ghost);
      }, 7_000);
    };

    socket.onmessage = event => {
      if (this.disposed || !(event.data instanceof ArrayBuffer)) return;

      let frame;
      try {
        frame = decode(new Uint8Array(event.data));
      } catch {
        return;
      }

      switch (frame.type) {
        case MessageType.ROOM_STATE: {
          const hashes = frame.members.map(bytes =>
            bytesToHex(Uint8Array.from(bytes))
          );
          this.options.callbacks.onRoomState(hashes);
          break;
        }
        case MessageType.CHAT_MESSAGE: {
          if (frame.from !== this.options.pubKeyHash) {
            this.sendAck(frame.msgId);
          }
          this.options.callbacks.onChatMessage(frame);
          break;
        }
        case MessageType.KEY_EXCHANGE: {
          const xPubHex = bytesToHex(Uint8Array.from(frame.publicKey));
          this.options.callbacks.onKeyExchange(frame.from, xPubHex);
          break;
        }
        case MessageType.DELIVERY_ACK: {
          this.options.callbacks.onDeliveryAck(frame.from, frame.msgId);
          break;
        }
        case MessageType.ERROR: {
          this.options.callbacks.onProtocolError(
            frame.code,
            PROTOCOL_ERROR_LABELS[frame.code] ?? "Relay protocol error"
          );
          break;
        }
      }
    };

    socket.onclose = event => {
      if (this.ws === socket) {
        this.ws = null;
      }
      this.clearHeartbeat();

      if (this.disposed) {
        this.options.callbacks.onStatusChange("closed");
        return;
      }

      if (event.code === 4410) {
        this.disposed = true;
        this.options.callbacks.onStatusChange(
          "purged",
          event.reason || "Channel expired or purged"
        );
        return;
      }

      if (event.code === 1008 || event.code === 1002) {
        this.disposed = true;
        this.options.callbacks.onStatusChange(
          "closed",
          event.reason || "Channel authorization failed"
        );
        return;
      }

      this.scheduleReconnect();
    };
  }

  sendChat(input: {
    msgId: number;
    timestamp: bigint;
    iv: Uint8Array;
    cipherText: Uint8Array;
    burn: boolean;
  }): boolean {
    return this.sendBinary(
      encode({
        type: MessageType.CHAT_MESSAGE,
        roomToken: this.options.roomToken,
        from: this.options.pubKeyHash,
        msgId: input.msgId,
        timestamp: input.timestamp,
        iv: input.iv,
        cipherText: input.cipherText,
        burn: input.burn,
      })
    );
  }

  sendKeyExchange(): boolean {
    return this.sendBinary(
      encode({
        type: MessageType.KEY_EXCHANGE,
        roomToken: this.options.roomToken,
        from: this.options.pubKeyHash,
        publicKey: hexToBytes(this.options.xPubHex),
      })
    );
  }

  sendAck(msgId: number): boolean {
    return this.sendBinary(
      encode({
        type: MessageType.DELIVERY_ACK,
        roomToken: this.options.roomToken,
        from: this.options.pubKeyHash,
        msgId,
      })
    );
  }

  sendPresencePing(ghost: boolean): boolean {
    this.ghost = ghost;
    return this.sendBinary(
      encode({
        type: MessageType.PRESENCE_PING,
        roomToken: this.options.roomToken,
        from: this.options.pubKeyHash,
        ghost,
      })
    );
  }

  sendLeave(): boolean {
    return this.sendBinary(
      encode({
        type: MessageType.LEAVE_ROOM,
        roomToken: this.options.roomToken,
      })
    );
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimers();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.sendLeave();
        }
        this.ws.close(1000, "Client disconnected");
      } catch {
        // Ignore close errors cleanly
      }
      this.ws = null;
    }
  }

  private sendBinary(frame: Uint8Array): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(toSendableBuffer(frame));
    return true;
  }

  private scheduleReconnect(): void {
    this.reconnectAttempts += 1;
    const delayMs = Math.min(8_000, 900 * 2 ** (this.reconnectAttempts - 1));
    this.options.callbacks.onStatusChange("reconnecting");
    this.reconnectTimer = window.setTimeout(() => {
      this.connect();
    }, delayMs);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
