import { MappingProjectState } from "./mappingTypes";

const CHANNEL_PREFIX = "aimuse-mapping-sync-";

export interface SyncMessage {
  type: "STATE_UPDATE" | "REQUEST_STATE";
  state?: MappingProjectState;
  senderId: string;
}

export function createMappingSyncChannel(
  projectId: string,
  senderId: string,
  onReceiveState: (state: MappingProjectState) => void,
  onStateRequested?: () => void,
) {
  if (typeof BroadcastChannel === "undefined") {
    return {
      broadcastState: (_state: MappingProjectState) => {},
      requestState: () => {},
      close: () => {},
    };
  }

  const channel = new BroadcastChannel(`${CHANNEL_PREFIX}${projectId}`);

  channel.onmessage = (event: MessageEvent<SyncMessage>) => {
    const msg = event.data;
    if (!msg || msg.senderId === senderId) return;
    if (msg.type === "STATE_UPDATE" && msg.state) {
      onReceiveState(msg.state);
    } else if (msg.type === "REQUEST_STATE" && onStateRequested) {
      onStateRequested();
    }
  };

  return {
    broadcastState(state: MappingProjectState) {
      try {
        channel.postMessage({
          type: "STATE_UPDATE",
          state,
          senderId,
        } satisfies SyncMessage);
      } catch {
        // ignore serialization errors
      }
    },
    requestState() {
      try {
        channel.postMessage({
          type: "REQUEST_STATE",
          senderId,
        } satisfies SyncMessage);
      } catch {
        // ignore
      }
    },
    close() {
      channel.close();
    },
  };
}
