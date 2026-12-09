import type { BoardCore } from "pixiboardjs/core";
import { planTidyMoves } from "../../../shared/board/tidy.js";
import { deletePairsSchema, tidySchema } from "../../../shared/schemas/agent.schema.js";
export function tidyCanvas(core: BoardCore, raw: unknown) {
  const { nodeIds } = tidySchema.parse(raw);
  const nodes = core.document.toJSON().nodes;
  if (nodeIds) {
    const missing = nodeIds.filter((id) => !nodes.some((n) => n.id === id));
    if (missing.length) throw new Error("整理失败，找不到节点：" + missing.join("、"));
    if (new Set(nodeIds).size < 2) throw new Error("至少需要 2 个不同节点才能整理");
  }
  const moves = planTidyMoves(nodes, { targetIds: nodeIds, edges: core.connections.list() });
  if (moves.length)
    core.transaction(
      "Agent tidy",
      () => {
        for (const move of moves) core.nodes.update(move.id, { x: move.to.x, y: move.to.y });
      },
      { origin: "agent" },
    );
  return {
    ok: true as const,
    data: {
      type: "tidy",
      moved: moves.length,
      revision: core.document.toJSON().revision,
      nodes: moves.map((m) => ({ id: m.id, ...m.to })),
    },
  };
}
export function resolveDeletePairs(core: BoardCore, input: Record<string, unknown>) {
  if (input.type !== "delete" || !Array.isArray(input.connections))
    return { input, warnings: [] as string[] };
  const pairs = deletePairsSchema.parse(input.connections);
  const ids = new Set(
    Array.isArray(input.connectionIds)
      ? input.connectionIds.filter((id): id is string => typeof id === "string")
      : [],
  );
  const warnings: string[] = [];
  for (const pair of pairs) {
    const matched = core.connections
      .list()
      .filter((c) => c.source === pair.from && c.target === pair.to);
    if (!matched.length) warnings.push("未找到连线 " + pair.from + " → " + pair.to);
    for (const edge of matched) ids.add(edge.id);
  }
  const { connections: _connections, ...rest } = input;
  return { input: { ...rest, connectionIds: [...ids] }, warnings };
}
