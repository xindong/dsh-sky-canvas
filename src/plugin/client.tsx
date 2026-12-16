import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-client-ui-conversation/client";
import type {} from "@deepseek-ai/dsh-client-ui-layout/client";
import type {} from "@deepseek-ai/dsh-client-ui-renderer/client";
import type {} from "@deepseek-ai/dsh-client-ui-session/client";
import type {} from "@deepseek-ai/dsh-client-ui-sidebar/client";
import type {} from "@deepseek-ai/dsh-client-ui-workspace/client";
import type { SessionId } from "@deepseek-ai/dsh-session/types";
import { PanelsTopLeft } from "lucide-react";
import css from "../client/app.css?inline";
import { WorkbenchConversation } from "../client/features/conversations/Conversation.tsx";
import { PlaybookTags } from "../client/features/conversations/PlaybookTags.tsx";
import { PromptPolish } from "../client/features/conversations/PromptPolish.tsx";
import { SelectionDock } from "../client/features/conversations/SelectionDock.tsx";
import { SidebarSelection } from "../client/features/conversations/SidebarSelection.tsx";
import { ResultCard } from "../client/features/generation/ResultCard.tsx";
import {
  disposeImageWorker,
  disposeModelRenderer,
  disposePdfDocuments,
} from "../client/features/previews/page.ts";
import { HostCommands } from "../client/features/workbench/HostCommands.tsx";
import hostCss from "../client/features/workbench/host.css?inline";
import type { HostServices } from "../client/features/workbench/host.ts";
import {
  installWorkbenchMode,
  WORKBENCH_EXIT,
  WORKBENCH_PANEL,
} from "../client/features/workbench/navigation.ts";
import { WorkbenchEntry } from "../client/features/workbench/WorkbenchEntry.tsx";
import { installLocale, NAMESPACE, translate } from "../client/i18n/index.ts";

declare const __SKY_SOURCE_ID__: string;
export const inject = [
  "slots",
  "locale",
  "layout",
  "sessions",
  "conversation",
  "uiConversation",
  "uiSession",
  "uiWorkspace",
];
export function apply(ctx: Context) {
  installLocale(ctx);
  ctx.effect(
    () =>
      ctx.slots.inject("tool.call.toolview", () =>
        ctx.slots.register({ name: "tool.call.toolview", key: "inspect_aigc" }, ResultCard),
      ),
    "sky-canvas: generation results",
  );
  ctx.effect(
    () => () => {
      disposeImageWorker();
      void disposePdfDocuments();
      void disposeModelRenderer();
    },
    "sky-canvas: preview resources",
  );
  const openCanvas = () => ctx.layout.selectPanel(WORKBENCH_PANEL);
  ctx.effect(
    () =>
      ctx.slots.inject("shell.overlay", () =>
        ctx.slots.register({ name: "shell.overlay", id: "sky-canvas: tool commands" }, (props) => (
          <HostCommands {...props} open={openCanvas} />
        )),
      ),
    "sky-canvas: tool commands",
  );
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
  ctx.effect(
    () =>
      ctx.slots.inject("conversation.input.left", () =>
        ctx.slots.register(
          { name: "conversation.input.left", id: "sky-canvas: prompt polish" },
          PromptPolish,
        ),
      ),
    "sky-canvas: prompt polish",
  );
  ctx.effect(
    () =>
      ctx.slots.inject("conversation.input.dock", () =>
        ctx.slots.register(
          { name: "conversation.input.dock", id: "sky-canvas: selection previews", order: 10 },
          SelectionDock,
        ),
      ),
    "sky-canvas: selection previews",
  );
  ctx.effect(
    () =>
      ctx.slots.inject("conversation.input.overlay", () =>
        ctx.slots.register(
          { name: "conversation.input.overlay", id: "sky-canvas: playbook tags" },
          PlaybookTags,
        ),
      ),
    "sky-canvas: playbook tags",
  );
  ctx.effect(() => {
    const style = document.createElement("style");
    style.dataset.plugin = "dsh-sky-canvas";
    style.dataset.sourceId =
      typeof __SKY_SOURCE_ID__ === "undefined" ? "development" : __SKY_SOURCE_ID__;
    style.textContent = css + hostCss;
    document.head.append(style);
    return () => style.remove();
  }, "sky-canvas: styles");
  const host: HostServices = {
    openWorkspace: (id, adopt) => ctx.uiWorkspace.openWorkspace(id, adopt),
    send: async (sessionId, text) => {
      const session = ctx.sessions.binding(sessionId as SessionId)?.session;
      if (!session) throw new Error(translate("composer.noSession"));
      const submission = session.beginSubmission({ mode: "queue", text, attachments: [] });
      const result = await session.prompt(
        [{ type: "text", text }],
        "queue",
        undefined,
        submission.requestId,
      );
      if (!result.ok) throw new Error(result.error.message);
    },
  };
  ctx.effect(
    () =>
      ctx.slots.inject("main", function* () {
        yield ctx.slots.register(
          {
            name: "main",
            key: "dsh-sky-canvas",
            locale: NAMESPACE,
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
