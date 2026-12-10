import type { Context } from "@deepseek-ai/cordis";
import type { PreStepDecision } from "@deepseek-ai/dsh-agent";
import { type ContextFormed, createUserMessage } from "@deepseek-ai/dsh-llm";
import type { CanvasDatabase } from "../server/db/index.js";
import { loadDocument } from "../server/features/canvases/documents.js";
import {
  type SelectionRegistry,
  selectionContext,
} from "../server/features/conversations/selection.js";
import { readSend } from "../server/features/settings/settings.routes.js";
import { resolvePreferences } from "../shared/settings.js";

declare module "@deepseek-ai/dsh-llm" {
  interface MessageSourceMap {
    "dsh-sky-canvas": { kind: "dsh-sky-canvas" } & ContextFormed;
  }
}

export function installCanvasContext(
  ctx: Context,
  database: CanvasDatabase,
  selections: SelectionRegistry,
) {
  return ctx.on(
    "agent/pre-step",
    async ({ agent, step, signal }, next): Promise<PreStepDecision> => {
      const decision = await next();
      if (decision.kind === "reject" || signal.aborted || step !== 1) return decision;
      const selection = selections.get(agent.session.id);
      if (!selection?.nodeIds.length) return decision;
      const doc = await database.write((tx) => loadDocument(tx, selection.canvasId));
      if (!doc || signal.aborted) return decision;
      const preferences = resolvePreferences(selection.locale ?? "zh-CN", await readSend(database));
      const text = selectionContext(
        selection.canvasId,
        doc,
        selection.nodeIds,
        undefined,
        preferences,
      );
      return {
        ...decision,
        messages: [
          ...decision.messages,
          createUserMessage({
            content: [{ type: "text", text }],
            source: {
              kind: "dsh-sky-canvas",
              form: "snapshot",
              sections: [{ name: "canvas-selection", text }],
            },
          }),
        ],
      };
    },
    { prepend: true },
  );
}
