import type { Context } from "@deepseek-ai/cordis";
import { defineTool } from "@deepseek-ai/dsh-tools";
import type { PlaybookSync } from "../server/features/playbooks/cloud.js";
import type { PlaybookStore } from "../server/features/playbooks/store.js";
export const jsonOutput = {
  schema: { type: "json" },
  render: (_args: unknown, value: unknown) => [
    { type: "text" as const, text: JSON.stringify(value) },
  ],
} as const;
export const jsonValue = (value: unknown) => JSON.parse(JSON.stringify(value));
export function installPlaybookTools(ctx: Context, store: PlaybookStore, sync?: PlaybookSync) {
  const search = ctx.tools.register(
    defineTool({
      name: "search_playbook",
      environment: "independent",
      description:
        "只读查找无界画布秘籍（可复用创作流程）。query + with_body 一步取最匹配正文；无参数分页浏览；ids 一次读取 1–5 条完整正文。",
      parameters: {
        query: { type: "string" },
        with_body: { type: "boolean" },
        limit: { type: "integer" },
        page: { type: "integer" },
        ids: { type: "array", items: { type: "string" } },
      },
      output: jsonOutput,
      async execute(input, exec) {
        exec.signal.throwIfAborted();
        void sync?.sync();
        return jsonValue(await store.search(input));
      },
    }),
  );
  const edit = ctx.tools.register(
    defineTool({
      name: "edit_playbook",
      environment: "independent",
      description:
        "仅在用户明确要求时新建、局部修改或删除自建秘籍。update 未传字段保留原值。官方精选只读，需要定制时 create 另存。",
      parameters: {
        op: { type: "string", enum: ["create", "update", "delete"], required: true },
        id: { type: "string" },
        name: { type: "string" },
        description: { type: "string" },
        whenToUse: { type: "string" },
        keywords: { type: "array", items: { type: "string" } },
        body: { type: "string" },
      },
      output: jsonOutput,
      async execute(input, exec) {
        exec.signal.throwIfAborted();
        return jsonValue(await store.edit(input));
      },
    }),
  );
  return () => {
    edit();
    search();
  };
}
