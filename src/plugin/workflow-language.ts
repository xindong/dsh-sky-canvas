import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-llm";
import type { SessionId } from "@deepseek-ai/dsh-session/types";
import type { WorkbenchCommands } from "../server/features/workbench/commands.js";
import type { Language } from "../server/features/workflows/execute.js";

export function workflowLanguage(ctx: Context, commands: WorkbenchCommands): Language {
  return {
    current(canvasId, sessionId) {
      const session = sessionId ?? commands.sessionViewing(canvasId);
      const ref = session ? ctx.agents.get(session as SessionId)?.model.current() : undefined;
      return ref ? { provider: ref.provider, model: ref.model } : undefined;
    },
    async complete(model, prompt, signal) {
      const parts: string[] = [];
      for await (const event of ctx.llm.stream({
        ...model,
        signal,
        messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
      })) {
        if (event.type === "block-end" && event.block.type === "text") parts.push(event.block.text);
        if (event.type === "finish" && event.reason.kind === "stop") return parts.join("\n").trim();
      }
      throw Error("incomplete");
    },
  };
}
