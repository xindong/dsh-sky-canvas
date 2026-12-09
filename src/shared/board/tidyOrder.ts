// Source: sky-canvas/packages/protocol/src/tidyGraph.ts (MIT).
import type { GraphNode } from "./tidyFans.js";
export function orderLayers(
  layers: GraphNode[][],
  preds: Map<string, string[]>,
  succs: Map<string, string[]>,
) {
  // 重心排序减少交叉
  const index = new Map<string, number>();
  for (const layer of layers)
    layer.forEach((n, i) => {
      index.set(n.id, i);
    });
  const sortLayer = (layer: GraphNode[], nbr: Map<string, string[]>) => {
    const k = (n: GraphNode) => {
      const l = nbr.get(n.id) ?? [];
      return l.length ? l.reduce((s, id) => s + index.get(id)!, 0) / l.length : index.get(n.id)!;
    };
    const keyed = layer.map((n) => ({ n, k: k(n) }));
    keyed.sort((a, b) => a.k - b.k || index.get(a.n.id)! - index.get(b.n.id)!);
    keyed.forEach(({ n }, i) => {
      layer[i] = n;
      index.set(n.id, i);
    });
  };
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < layers.length; i++) sortLayer(layers[i], preds);
    for (let i = layers.length - 2; i >= 0; i--) sortLayer(layers[i], succs);
  }
}
