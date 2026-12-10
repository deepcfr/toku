export interface ChatTimelineItem {
  clientMsgId: string;
  msgId: number;
  senderHash: string;
  isSelf: boolean;
  text: string;
  sentAt: number;
  ttlSeconds: number | null;
  expiresAtMs: number | null;
  hidden: boolean;
  suite: "pairwise" | "channel";
  acked: boolean;
  dissolving: boolean;
}

export interface ChannelMemberSummary {
  pubKeyHash: string;
  xPubHex?: string;
  label: string;
  online: boolean;
  isSelf: boolean;
}
