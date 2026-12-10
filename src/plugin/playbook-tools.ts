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
        "只读查找无界画布「秘籍」（可复用的创作流程、套路与模板）。用户要套用某种做法、风格或流程时先查：已知意图或名称就传 {query, with_body:true}，一步拿到最匹配秘籍的完整正文并照步骤执行；不传参数分页浏览概览（自建在前，官方精选在后）；已知 id 时用 ids（1–5 个）读详情。",
      parameters: {
        query: { type: "string", description: "关键词或用户意图（≤200 字符）；按匹配度排序。" },
        with_body: {
          type: "boolean",
          description: "true 时在预算内附带最匹配秘籍的完整正文（至少 1 条，最多前 2 条）。",
        },
        limit: { type: "integer", description: "每页条数，1–20，默认 20。" },
        page: { type: "integer", description: "页码，从 1 开始。" },
        ids: {
          type: "array",
          items: { type: "string" },
          description: "按 id 读取完整详情与正文（1–5 个）；传入时忽略其他参数。",
        },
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
        "替用户新建、局部修改或删除自建秘籍。仅在用户明确要求保存、改动或删除秘籍时调用，不要自作主张存。update 未传的字段保持原值；官方精选只读，要定制就用 create 另存为自建。",
      parameters: {
        op: {
          type: "string",
          enum: ["create", "update", "delete"],
          required: true,
          description: "create 新增（需 name）；update 局部修改（需 id）；delete 删除（需 id）。",
        },
        id: {
          type: "string",
          description: "目标秘籍 id；update 和 delete 必填，官方精选不可改删。",
        },
        name: { type: "string", description: "秘籍名称（≤100 字符）；create 必填。" },
        body: {
          type: "string",
          description: "正文：Markdown 步骤、风格规范或注意事项（≤32000 字符）。",
        },
        description: { type: "string", description: "一句话说明这条秘籍做什么（≤300 字符）。" },
        whenToUse: { type: "string", description: "什么场景下适用（≤500 字符）。" },
        keywords: {
          type: "array",
          items: { type: "string" },
          description: "检索关键词（最多 20 个，每个 ≤40 字符）。",
        },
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
