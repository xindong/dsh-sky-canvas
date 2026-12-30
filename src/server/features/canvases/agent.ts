import { createPixiBoardAgentTools } from "pixiboardjs/agent-tools";
import { createBoardCapabilities } from "pixiboardjs/capabilities";
import { createBoardCore } from "pixiboardjs/core";
import { createBoardIdFactory } from "../../../shared/board/id.js";
import { createNodeTypeRegistry, NODE_TYPES } from "../../../shared/board/node-types.js";
import type { CanvasDatabase } from "../../db/index.js";
import { agentAssetServices, prepareImports } from "../assets/agent-import.js";
import { enrich } from "../workflows/inspect.js";
import { runningFrames } from "../workflows/locks.js";
import { resolveDeletePairs, tidyCanvas, viewCanvas } from "./agent-operations.js";
import { loadDocument, persistDocument, validateDocument } from "./documents.js";
import { hasImportSources, type ImportTracker } from "./importing.js";

export async function callCanvasAgent(
  database: CanvasDatabase,
  canvasId: string,
  operation: "canvas.read" | "canvas.write",
  input: unknown,
  signal?: AbortSignal,
  cwd?: string,
  imports?: ImportTracker,
) {
  // Held until the batch is committed, so a panel never reconciles half an import.
  const release =
    operation === "canvas.write" && hasImportSources(input) ? imports?.begin(canvasId) : undefined;
  return runCanvasAgent(database, canvasId, operation, input, signal, cwd).finally(() =>
    release?.(),
  );
}

async function runCanvasAgent(
  database: CanvasDatabase,
  canvasId: string,
  operation: "canvas.read" | "canvas.write",
  input: unknown,
  signal?: AbortSignal,
  cwd?: string,
) {
  const prepared =
    operation === "canvas.write" ? await prepareImports(input, cwd, signal) : new Map();
  return database
    .write(async (tx) => {
      signal?.throwIfAborted();
      const document = await loadDocument(tx, canvasId);
      if (!document) throw new Error("canvas_not_found");
      const core = createBoardCore({
        document,
        nodeTypes: createNodeTypeRegistry(),
        idFactory: createBoardIdFactory(() => new Set(document.nodes.map((node) => node.id))),
      });
      const tools = createPixiBoardAgentTools(
        createBoardCapabilities(core, agentAssetServices(tx, document, prepared)),
        {
          nodeTypes:
            operation === "canvas.read"
              ? [...NODE_TYPES]
              : NODE_TYPES.filter(
                  (type) => type !== "processing" && type !== "frame" && type !== "llm",
                ),
          reads: ["map", "nodes", "assets"],
          sources: { content: true, url: true, file: true },
          locale: "zh-CN",
        },
      );
      const payload = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
      const resolved = resolveDeletePairs(core, payload);
      if (operation === "canvas.write" && payload.type !== "view") {
        const lockedFrames = await runningFrames(tx, canvasId);
        if (lockedFrames.size) {
          const byId = new Map(document.nodes.map((node) => [node.id, node]));
          const hits = new Set<string>();
          if (payload.type === "tidy" && !Array.isArray(payload.nodeIds))
            for (const id of lockedFrames) hits.add(id);
          for (const id of Array.isArray(payload.nodeIds) ? payload.nodeIds : [])
            if (typeof id === "string") hits.add(id);
          for (const item of Array.isArray(payload.updates) ? payload.updates : [])
            if (
              item &&
              typeof item === "object" &&
              typeof (item as { id?: unknown }).id === "string"
            )
              hits.add((item as { id: string }).id);
          for (const edgeId of Array.isArray(resolved.input.connectionIds)
            ? resolved.input.connectionIds
            : []) {
            const edge = core.connections.list().find((c) => c.id === edgeId);
            if (edge) {
              hits.add(edge.source);
              hits.add(edge.target);
            }
          }
          for (const id of hits) {
            const target = byId.get(id);
            if (lockedFrames.has(id) || (target?.parentId && lockedFrames.has(target.parentId)))
              throw new Error("running");
          }
        }
      }
      const noop =
        operation === "canvas.write" &&
        payload.type === "delete" &&
        Array.isArray(payload.connections) &&
        !(resolved.input.connectionIds as unknown[] | undefined)?.length &&
        !(resolved.input.nodeIds as unknown[] | undefined)?.length;
      if (operation === "canvas.write" && payload.type === "view") {
        const view = viewCanvas(core, payload);
        await persistDocument(tx, canvasId, view.document);
        return view.result;
      }
      const result = noop
        ? {
            ok: true as const,
            data: { type: "delete", deletedNodeIds: [], deletedConnectionIds: [] },
          }
        : operation === "canvas.write" && payload.type === "tidy"
          ? tidyCanvas(core, payload)
          : await tools.call(operation, resolved.input, { origin: "agent", signal });
      signal?.throwIfAborted();
      // Throwing rolls back assets imported by a batch that later fails validation.
      if (!result.ok) throw new AgentBatchError(result);
      if (operation === "canvas.write")
        await persistDocument(tx, canvasId, validateDocument(core.document.toJSON()));
      return {
        ...result,
        ...(operation === "canvas.read"
          ? { data: enrich(document, result.data) as typeof result.data }
          : {}),
        ...(operation === "canvas.read" && document.viewport
          ? { viewport: document.viewport }
          : {}),
        ...(resolved.warnings.length ? { warnings: resolved.warnings } : {}),
      };
    })
    .catch((error: unknown) => {
      if (error instanceof AgentBatchError) return error.result;
      throw error;
    });
}
class AgentBatchError extends Error {
  constructor(readonly result: { ok: false; error: unknown }) {
    super("Canvas batch rejected");
  }
}
