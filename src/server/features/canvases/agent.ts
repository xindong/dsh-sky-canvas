import { createPixiBoardAgentTools } from "pixiboardjs/agent-tools";
import { createBoardCapabilities } from "pixiboardjs/capabilities";
import { createBoardCore } from "pixiboardjs/core";
import { createNodeTypeRegistry, NODE_TYPES } from "../../../shared/board/node-types.js";
import type { CanvasDatabase } from "../../db/index.js";
import { loadDocument, persistDocument } from "./documents.js";

/** All SDK work here is local and synchronous/CPU-only; no I/O services enter the write transaction. */
export function callCanvasAgent(
  database: CanvasDatabase,
  canvasId: string,
  operation: "canvas.read" | "canvas.write",
  input: unknown,
  signal?: AbortSignal,
) {
  return database.write(async (tx) => {
    signal?.throwIfAborted();
    const document = await loadDocument(tx, canvasId);
    if (!document) throw new Error("canvas_not_found");
    const core = createBoardCore({ document, nodeTypes: createNodeTypeRegistry() });
    const tools = createPixiBoardAgentTools(createBoardCapabilities(core), {
      nodeTypes: NODE_TYPES.filter((type) => type !== "processing"),
      reads: ["map", "nodes", "assets"],
      sources: { content: false, url: false, file: false },
      locale: "zh-CN",
    });
    const result = await tools.call(operation, input, { origin: "agent", signal });
    signal?.throwIfAborted();
    if (operation === "canvas.write" && result.ok)
      await persistDocument(tx, canvasId, core.document.toJSON());
    return result;
  });
}
