// row shapes mirror the migrations 1:1, update both together
// TIMESTAMPTZ -> Date, BYTEA -> Buffer, UUID/INT -> string/number

export type DeliveryStatus = "PENDING" | "DELIVERED" | "EXPIRED" | "FAILED";
export type IncidentLabel =
  "RATE_LIMIT_REDIS" | "MALFORMED_FRAME" | "ROOM_SPAM";

// rooms table
export interface RoomRow {
  token: string;
  created_at: Date;
  expires_at: Date | null;
  is_dm: boolean;
}

// room_messages table
export interface RoomMessageRow {
  room_token: string;
  message_id: number;
  ciphertext: Buffer;
  iv: Buffer;
  burn_after_read?: boolean;
  created_at: Date;
}

// delivery_receipts table
// column stays recipient_hash (row role), value stored is a pubKeyHash
export interface DeliveryReceiptRow {
  id: string;
  room_token: string;
  recipient_hash: string;
  message_id: number;
  status: DeliveryStatus;
  attempted_at: Date;
  delivered_at: Date | null;
}

// security_incident_log table
export interface SecurityIncidentLogRow {
  id: string;
  identity_hash: string;
  incident_type: IncidentLabel;
  occurred_at: Date;
  room_token: string | null;
}

// active_bans table
export interface ActiveBanRow {
  identity_hash: string;
  reason: string | null;
  banned_at: Date;
  expires_at: Date;
}

// push_subscriptions table
export interface PushSubscriptionRow {
  id: string;
  pub_key_hash: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: Date;
  updated_at: Date;
}

// Background queue contract shared between API producer and worker consumer
export const WORKER_QUEUE_NAME = "toku-worker";

export interface TrackMessageJob {
  type: "TRACK_MESSAGE";
  roomToken: string;
  msgId: number;
  ciphertextHex: string;
  ivHex: string;
  recipientHashes: string[];
  burn?: boolean;
  createdAt: number;
}

export interface MarkDeliveredJob {
  type: "MARK_DELIVERED";
  roomToken: string;
  msgId: number;
  recipientHash: string;
  deliveredAt: number;
}

export interface CleanupJob {
  type: "CLEANUP_EXPIRED";
  timestamp?: number;
}

export type PushEventType =
  "CHAT_MESSAGE" | "DIRECT_INVITE" | "INBOX_MESSAGE" | "INBOX_REPLY";

export interface SendPushJob {
  type: "SEND_PUSH";
  recipientHashes: string[];
  eventType: PushEventType;
  channelToken?: string;
}

export type WorkerJob =
  TrackMessageJob | MarkDeliveredJob | CleanupJob | SendPushJob;
