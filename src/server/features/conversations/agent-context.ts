import { resolvePreferences } from "../../../shared/settings.js";
import type { CanvasDatabase } from "../../db/index.js";
import { loadDocument } from "../canvases/documents.js";
import { readSend } from "../settings/settings.routes.js";
import { type SelectionRegistry, selectionContext } from "./selection.js";

/** The text the Agent receives for a session's reported selection, or undefined when none. */
export async function agentContext(
  database: CanvasDatabase,
  selections: SelectionRegistry,
  sessionId: string,
  signal?: AbortSignal,
) {
  const selection = selections.get(sessionId);
  if (!selection) return undefined;
  if (!selection.nodeIds.length)
    return (
      '本消息来自无界画布，无选区。创作流用 draw_canvas 的 flow 编辑，run_flow 先预览。单次媒体生成只用 draw_canvas(type="generate", canvas_id=' +
      JSON.stringify(selection.canvasId) +
      ")，不要另调 run_aigc。"
    );
  const doc = await database.write((tx) => loadDocument(tx, selection.canvasId));
  if (!doc || signal?.aborted) return undefined;
  const preferences = resolvePreferences(selection.locale ?? "zh-CN", await readSend(database));
  return selectionContext(selection.canvasId, doc, selection.nodeIds, undefined, preferences);
}
