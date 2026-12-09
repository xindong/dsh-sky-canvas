import type { SessionReference } from "@deepseek-ai/dsh-api-session-controller/client";
import type { WorkspaceSelectedHandler } from "@deepseek-ai/dsh-client-ui-conversation/client";
import type {
  InjectFace,
  PropsRenderFactories,
  PropsRenderSlots,
  PropsRuntime,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import type { SessionId } from "@deepseek-ai/dsh-session/types";
import type { createSelectionBridge } from "../conversations/attachments.ts";

declare module "@deepseek-ai/dsh-api-session-controller/client" {
  interface SessionReferenceSourceMap {
    "sky-canvas": unknown;
  }
}
declare module "@deepseek-ai/dsh-client-ui-slots/client" {
  interface SlotMap {
    "sky-canvas.conversation": { kind: "single"; scope: "session-maybe" };
  }
}
export interface HostServices {
  retain(id: SessionId): SessionReference;
  openWorkspace: WorkspaceSelectedHandler;
  bridge(
    reference: SessionReference,
    onRemove: (id: string) => void,
  ): ReturnType<typeof createSelectionBridge>;
}
export type WorkbenchProps = PropsRuntime<"main"> & PropsRenderSlots<"sky-canvas.conversation">;
export type NativeConversationProps = PropsRuntime<"sky-canvas.conversation"> &
  PropsRenderFactories &
  InjectFace<{ host: HostServices }>;
