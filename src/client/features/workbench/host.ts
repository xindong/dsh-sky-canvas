import type { WorkspaceSelectedHandler } from "@deepseek-ai/dsh-client-ui-conversation/client";
import type {
  InjectFace,
  PropsLocale,
  PropsRenderFactories,
  PropsRenderSlots,
  PropsRuntime,
} from "@deepseek-ai/dsh-client-ui-slots/client";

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
  openWorkspace: WorkspaceSelectedHandler;
}
export type WorkbenchProps = PropsRuntime<"main"> &
  PropsRenderSlots<"sky-canvas.conversation"> &
  PropsLocale<"sky-canvas">;
export type NativeConversationProps = PropsRuntime<"sky-canvas.conversation"> &
  PropsRenderFactories &
  InjectFace<{ host: HostServices }>;
