import type { Context } from "@deepseek-ai/cordis";
import type { PreStepDecision } from "@deepseek-ai/dsh-agent";
import { type ContextFormed, createUserMessage } from "@deepseek-ai/dsh-llm";
import type { CanvasDatabase } from "../server/db/index.js";
import { agentContext } from "../server/features/conversations/agent-context.js";
import type { SelectionRegistry } from "../server/features/conversations/selection.js";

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
      const text = await agentContext(database, selections, agent.session.id, signal);
      if (!text) return decision;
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
