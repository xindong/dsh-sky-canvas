import type { PixiBoard } from "pixiboardjs";
import { capability } from "../../../shared/schemas/generation.ts";
import { chosen } from "./Options.tsx";

type ProviderItem = { id: string; models: string[] };

export function ensureStepDrafts(
  board: PixiBoard,
  nodeId: string,
  mode: "only" | "downstream",
  providers?: ProviderItem[],
) {
  const first = providers?.find((p) => p.models.length > 0);
  const model = first?.models[0];
  if (!first || !model) return;
  const target = `${first.id}/${model}`;
  const defaults = chosen(Object.entries(capability(model).hints), {});
  const anchor = board.nodes.get(nodeId);
  if (!anchor) return;
  const scope = anchor.parentId;
  const targets = new Set<string>([nodeId]);
  if (mode === "downstream") {
    const edges = board.connections.list();
    const queue = [nodeId];
    while (queue.length) {
      const current = queue.shift()!;
      for (const edge of edges) {
        if (edge.source !== current || targets.has(edge.target)) continue;
        const next = board.nodes.get(edge.target);
        if (!next || next.parentId !== scope) continue;
        targets.add(next.id);
        queue.push(next.id);
      }
    }
  }
  const missing = [...targets].filter((id) => {
    const node = board.nodes.get(id);
    if (node?.type !== "processing") return false;
    const props = (node.props ?? {}) as { status?: string; draft?: { target?: string } };
    if (!["idle", "failed", "cancelled", "succeeded"].includes(props.status ?? "idle"))
      return false;
    return !props.draft?.target;
  });
  if (!missing.length) return;
  board.transaction(
    "Default generation model",
    () => {
      for (const id of missing) {
        const node = board.nodes.get(id);
        if (!node) continue;
        const props = (node.props ?? {}) as { draft?: Record<string, unknown> };
        const prev = props.draft ?? {};
        board.nodes.update(id, {
          props: {
            ...(node.props as object),
            draft: {
              intent: typeof prev.intent === "string" ? prev.intent : "",
              options:
                prev.options && typeof prev.options === "object" && !Array.isArray(prev.options)
                  ? prev.options
                  : defaults,
              ...prev,
              target,
            },
          },
        } as never);
      }
    },
    { origin: "ui", recordHistory: false } as never,
  );
}
