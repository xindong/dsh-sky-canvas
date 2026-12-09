import type { Context } from "@deepseek-ai/cordis";
import { defineTool } from "@deepseek-ai/dsh-tools";
import type { CanvasDatabase } from "../server/db/index.js";
import { callCanvasAgent } from "../server/features/canvases/agent.js";

const canvasId = {
  type: "string",
  required: true,
  description: "Canvas ID from the current canvas context or sky_canvas_list.",
} as const;
const ids = { type: "array", items: { type: "string" } } as const;
const objects = { type: "array", items: { type: "object", additionalProperties: true } } as const;
const output = {
  schema: { type: "json" },
  render: (_args: unknown, value: unknown) => [
    { type: "text" as const, text: JSON.stringify(value) },
  ],
} as const;

export function installCanvasTools(ctx: Context, database: CanvasDatabase) {
  const read = ctx.tools.register(
    defineTool({
      name: "inspect_canvas",
      environment: "independent",
      description:
        "Read a canvas map, selected nodes or asset information. No binary attachments. Use fields/limit/cursor for large canvases.",
      parameters: {
        canvas_id: canvasId,
        type: { type: "string", enum: ["map", "nodes", "assets"], required: true },
        ids,
        types: ids,
        kinds: ids,
        fields: ids,
        focus: ids,
        limit: { type: "integer" },
        cursor: { type: "string" },
        budget: { type: "integer" },
      },
      output,
      async execute({ canvas_id, ...input }, exec) {
        const result = await callCanvasAgent(
          database,
          canvas_id,
          "canvas.read",
          input,
          exec.signal,
        );
        return JSON.parse(JSON.stringify(result));
      },
    }),
  );
  const write = ctx.tools.register(
    defineTool({
      name: "draw_canvas",
      environment: "independent",
      description:
        "Create/update/delete canvas nodes and connections atomically. Text content uses props.text. Existing image assets can be referenced via assetRefs. File import is not yet available through this tool.",
      parameters: {
        canvas_id: canvasId,
        type: { type: "string", enum: ["create", "update", "delete"], required: true },
        nodes: objects,
        connections: objects,
        nodeIds: ids,
        connectionIds: ids,
      },
      output,
      async execute({ canvas_id, ...input }, exec) {
        const result = await callCanvasAgent(
          database,
          canvas_id,
          "canvas.write",
          input,
          exec.signal,
        );
        return JSON.parse(JSON.stringify(result));
      },
    }),
  );
  return () => {
    write();
    read();
  };
}
