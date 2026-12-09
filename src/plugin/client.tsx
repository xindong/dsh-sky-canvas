import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-client-ui-conversation/client";
import type {} from "@deepseek-ai/dsh-client-ui-layout/client";
import type {} from "@deepseek-ai/dsh-client-ui-renderer/client";
import type {} from "@deepseek-ai/dsh-client-ui-session/client";
import type {} from "@deepseek-ai/dsh-client-ui-sidebar/client";
import type {} from "@deepseek-ai/dsh-client-ui-workspace/client";
import { PanelsTopLeft } from "lucide-react";
import css from "../client/app.css?inline";
import { createSelectionBridge } from "../client/features/conversations/attachments.ts";
import { WorkbenchConversation } from "../client/features/conversations/Conversation.tsx";
import { SidebarSelection } from "../client/features/conversations/SidebarSelection.tsx";
import hostCss from "../client/features/workbench/host.css?inline";
import type { HostServices } from "../client/features/workbench/host.ts";
import {
  installWorkbenchMode,
  WORKBENCH_EXIT,
  WORKBENCH_PANEL,
} from "../client/features/workbench/navigation.ts";
import { WorkbenchEntry } from "../client/features/workbench/WorkbenchEntry.tsx";

export const inject = [
  "slots",
  "layout",
  "sessions",
  "conversation",
  "uiConversation",
  "uiSession",
  "uiWorkspace",
];
export function apply(ctx: Context) {
  ctx.effect(
    () =>
      ctx.slots.inject("shell.overlay", () =>
        ctx.slots.register(
          { name: "shell.overlay", id: "sky-canvas: current session" },
          SidebarSelection,
        ),
      ),
    "sky-canvas: current session highlight",
  );
  ctx.effect(() => {
    const style = document.createElement("style");
    style.dataset.plugin = "dsh-sky-canvas";
    style.textContent = css + hostCss;
    document.head.append(style);
    return () => style.remove();
  }, "sky-canvas: styles");
  const host: HostServices = {
    retain: (id) =>
      ctx.sessions.retain(id, { source: "sky-canvas", facets: { conversation: true } }),
    openWorkspace: (id, adopt) => ctx.uiWorkspace.openWorkspace(id, adopt),
    bridge: (reference, onRemove) => createSelectionBridge(ctx, reference, onRemove),
  };
  ctx.effect(
    () =>
      ctx.slots.inject("main", function* () {
        yield ctx.slots.register(
          {
            name: "main",
            key: "dsh-sky-canvas",
            children: { "sky-canvas.conversation": { kind: "single", scope: "session-maybe" } },
          },
          WorkbenchEntry,
        );
        yield ctx.slots.register({ name: "main", key: WORKBENCH_EXIT }, () => null);
      }),
    "sky-canvas: workbench",
  );
  ctx.effect(
    () =>
      ctx.slots.inject("sky-canvas.conversation", () =>
        ctx.slots.register(
          {
            name: "sky-canvas.conversation",
            inject: () => ({ host }),
          },
          WorkbenchConversation,
        ),
      ),
    "sky-canvas: native conversation",
  );
  ctx.effect(
    () =>
      ctx.slots.inject("sidebar.panellist", () => {
        let disposeEntry = () => {};
        const stop = installWorkbenchMode(
          ctx.layout,
          () => ctx.slots.entries("main").some((entry) => entry.options.key === WORKBENCH_PANEL),
          (active) => {
            disposeEntry();
            disposeEntry = ctx.slots.register(
              {
                name: "sidebar.panellist",
                id: active ? WORKBENCH_EXIT : WORKBENCH_PANEL,
                order: 70,
                label: () => (active ? "退出「无界画布」" : "无界画布"),
              },
              () => <PanelsTopLeft size={18} />,
            );
          },
        );
        return () => {
          stop();
          disposeEntry();
        };
      }),
    "sky-canvas: navigation",
  );
}
