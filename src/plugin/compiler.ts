import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-llm";
import type { SessionId } from "@deepseek-ai/dsh-session/types";
import { createLlmClient } from "@miragari/aigc-router";
import type { Compiler } from "../server/features/generation/compile.js";
import type { WorkbenchCommands } from "../server/features/workbench/commands.js";

/** Compiles with the model of the session looking at the canvas, else any model DSH offers. */
export function createCompiler(ctx: Context, commands: WorkbenchCommands): Compiler {
  async function selected(canvasId?: string, sessionId?: string) {
    const session = sessionId ?? (canvasId ? commands.sessionViewing(canvasId) : undefined);
    const agent = session ? ctx.agents.get(session as SessionId) : undefined;
    const current =
      agent?.model.current() ??
      ctx.agents
        .list()
        .map((a) => a.model.current())
        .find(Boolean);
    if (current) return current;
    for (const { id } of ctx.llm.listProviders()) {
      const [first] = await ctx.llm.listModels(id).catch(() => []);
      if (first) return { provider: id, model: first.id };
    }
  }
  return async (canvasId, sessionId, pinned) => {
    const model = pinned === undefined ? await selected(canvasId, sessionId) : pinned;
    if (!model) return undefined;
    return createLlmClient("dsh", async ({ prompt, signal }) => {
      const parts: string[] = [];
      for await (const chunk of ctx.llm.stream({
        ...model,
        signal,
        messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
      })) {
        if (chunk.type === "block-end" && chunk.block.type === "text") parts.push(chunk.block.text);
        if (chunk.type === "finish" && chunk.reason.kind === "stop") return parts.join("\n");
      }
      throw Error("compiler model did not finish");
    });
  };
}
