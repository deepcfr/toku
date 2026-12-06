import { hexToBytes } from "@toku/crypto";
import { encode, MessageType } from "@toku/protocol";
import { broadcastToRoom } from "../services/messageService";
import {
  getAllOnlineMembers,
  refreshHeartbeat,
  syncGlobalUserPresence,
} from "../services/presenceService";

// renews the 20s presence lease in redis when a client sends PRESENCE_PING
// and broadcasts updated room visibility if ghost mode toggled
export async function handlePresencePing(
  roomToken: string,
  pubKeyHash: string,
  ghost?: boolean
): Promise<void> {
  const result = await refreshHeartbeat({ roomToken, pubKeyHash, ghost });
  await syncGlobalUserPresence({ pubKeyHash, ghost: !result.visible });

  if (result.visibilityChanged) {
    await broadcastRoomState(roomToken);
  }
}

// fetches all visibly online members from redis, encodes a ROOM_STATE frame, and broadcasts to the room
export async function broadcastRoomState(roomToken: string): Promise<void> {
  const onlineHexList = await getAllOnlineMembers(roomToken);
  const members = onlineHexList.map(hex => hexToBytes(hex));

  const frame = encode({
    type: MessageType.ROOM_STATE,
    roomToken,
    members,
  });

  await broadcastToRoom(roomToken, frame);
}
