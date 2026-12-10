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
  if (!selection?.nodeIds.length) return undefined;
  const doc = await database.write((tx) => loadDocument(tx, selection.canvasId));
  if (!doc || signal?.aborted) return undefined;
  const preferences = resolvePreferences(selection.locale ?? "zh-CN", await readSend(database));
  return selectionContext(selection.canvasId, doc, selection.nodeIds, undefined, preferences);
}
