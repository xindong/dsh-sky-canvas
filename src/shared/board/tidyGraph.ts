// Source: sky-canvas/packages/protocol/src/tidyGraph.ts (MIT).
import type { LayoutEdge } from "pixiboardjs/core";
import {
  cleanEdges,
  collapseFans,
  type GraphBlock,
  type GraphNode,
  type GraphSpacing,
  isotonic,
} from "./tidyFans.js";
import { orderLayers } from "./tidyOrder.js";

export type { GraphNode } from "./tidyFans.js";

import { ceilTo, roundTo } from "./tidyPack.ts";

const SWEEPS = 6;
/** 一组相连节点的排版（相对坐标，左上角为原点）；网格块会展开成成员各自的位置 */
export function layoutGraph(
  input: readonly GraphNode[],
  rawEdges: readonly LayoutEdge[],
  sp: GraphSpacing,
): GraphBlock {
  const edges0 = cleanEdges(new Set(input.map((n) => n.id)), rawEdges);
  const { nodes, edges, clusters } = collapseFans(input, edges0, sp);
  const gapAbove = (n: GraphNode) => ceilTo(n.label ? sp.rowGap : sp.gap, sp.grid);

  // 去环：按阅读顺序深度优先，指回祖先的边忽略
  const out = new Map<string, string[]>();
  for (const e of edges) out.set(e.source, [...(out.get(e.source) ?? []), e.target]);
  const ordered = [...nodes].sort((a, b) => a.order - b.order);
  const state = new Map<string, 1 | 2>();
  const forward: LayoutEdge[] = [];
  for (const root of ordered) {
    if (state.has(root.id)) continue;
    const stack: Array<{ id: string; i: number }> = [{ id: root.id, i: 0 }];
    state.set(root.id, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const next = (out.get(top.id) ?? [])[top.i++];
      if (next === undefined) {
        state.set(top.id, 2);
        stack.pop();
        continue;
      }
      if (state.get(next) === 1) continue;
      forward.push({ source: top.id, target: next });
      if (!state.has(next)) {
        state.set(next, 1);
        stack.push({ id: next, i: 0 });
      }
    }
  }
  const preds = new Map<string, string[]>(),
    succs = new Map<string, string[]>();
  for (const e of forward) {
    preds.set(e.target, [...(preds.get(e.target) ?? []), e.source]);
    succs.set(e.source, [...(succs.get(e.source) ?? []), e.target]);
  }

  // 最长路径分层（拓扑序，无递归）
  const indeg = new Map(nodes.map((n) => [n.id, preds.get(n.id)?.length ?? 0]));
  const layerOf = new Map<string, number>();
  const queue = ordered.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  const topo: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    topo.push(id);
    layerOf.set(id, Math.max(-1, ...(preds.get(id) ?? []).map((p) => layerOf.get(p)!)) + 1);
    for (const s of succs.get(id) ?? []) {
      indeg.set(s, indeg.get(s)! - 1);
      if (indeg.get(s) === 0) queue.push(s);
    }
  }
  // 没有来源的节点拉到紧挨它最近的目标左边（从后往前，目标的层已定）
  for (const id of [...topo].reverse()) {
    if (preds.get(id)?.length) continue;
    const s = succs.get(id);
    if (s?.length) layerOf.set(id, Math.min(...s.map((t) => layerOf.get(t)!)) - 1);
  }
  // 去掉空层，层号压紧
  const used = [...new Set(layerOf.values())].sort((a, b) => a - b);
  const remap = new Map(used.map((l, i) => [l, i]));
  const layers: GraphNode[][] = used.map(() => []);
  for (const n of ordered) layers[remap.get(layerOf.get(n.id)!)!].push(n);
  for (const n of ordered) layerOf.set(n.id, remap.get(layerOf.get(n.id)!)!);

  orderLayers(layers, preds, succs);

  // 一层叠得太高时拆成几列并排（按层内顺序连续切分）。高度上限取最高的节点和「按可见区域比例摆成一块」的理想高度中较大的
  const stackHeight = (list: GraphNode[]) =>
    list.reduce((s, n, i) => s + n.height + (i ? gapAbove(n) : 0), 0);
  const padded = nodes.reduce((s, n) => s + (n.width + sp.columnGap) * (n.height + gapAbove(n)), 0);
  const limit = Math.max(
    ...nodes.map((n) => n.height),
    Math.sqrt(padded / Math.max(0.01, sp.aspect)),
  );
  const columns: GraphNode[][][] = layers.map((layer) => {
    const parts: GraphNode[][] = [[]];
    for (const n of layer) {
      const cur = parts[parts.length - 1];
      if (cur.length && stackHeight([...cur, n]) > limit) parts.push([n]);
      else cur.push(n);
    }
    return parts;
  });

  // 纵向：顶边对齐邻居，列内保序不重叠
  const top = new Map<string, number>();
  for (const parts of columns)
    for (const col of parts) {
      let y = 0;
      for (const n of col) {
        top.set(n.id, y);
        y += n.height + gapAbove(n);
      }
    }
  const both = new Map<string, string[]>();
  for (const n of nodes) both.set(n.id, [...(preds.get(n.id) ?? []), ...(succs.get(n.id) ?? [])]);
  const settleLayer = (i: number, nbr: Map<string, string[]>) => {
    for (const col of columns[i]) settle(col, nbr);
  };
  const settle = (layer: GraphNode[], nbr: Map<string, string[]>) => {
    if (!layer.length) return;
    const offsets: number[] = [];
    let o = 0;
    layer.forEach((n, i) => {
      if (i) o += layer[i - 1].height + gapAbove(n);
      offsets.push(o);
    });
    const desired = layer.map((n) => {
      const l = nbr.get(n.id) ?? [];
      return l.length ? l.reduce((s, id) => s + top.get(id)!, 0) / l.length : top.get(n.id)!;
    });
    const weight = layer.map((n) => Math.max(0.1, nbr.get(n.id)?.length ?? 0));
    const q = isotonic(
      desired.map((d, i) => d - offsets[i]),
      weight,
    );
    layer.forEach((n, i) => {
      top.set(n.id, q[i] + offsets[i]);
    });
  };
  for (let pass = 0; pass < SWEEPS; pass++) {
    for (let i = 1; i < layers.length; i++) settleLayer(i, preds);
    for (let i = layers.length - 2; i >= 0; i--) settleLayer(i, succs);
  }
  layers.forEach((_, i) => {
    settleLayer(i, both);
  });

  // 限高：整体平移到顶边为 0 后，每列从下往上收进总高度上限（上限 = 一列的高度上限，和最高那一列叠起来的高度取大）。
  // 对齐邻居会把特别高的节点（长截图等）挂到很低的位置，把整块撑高；宁可不对齐，也不撑高。
  const minTop = Math.min(...nodes.map((n) => top.get(n.id)!));
  const maxHeight = Math.max(limit, ...columns.flat().map(stackHeight));
  for (const col of columns.flat()) {
    let bottom = maxHeight;
    for (let i = col.length - 1; i >= 0; i--) {
      const n = col[i];
      const t = Math.min(top.get(n.id)! - minTop, bottom - n.height);
      top.set(n.id, t + minTop);
      bottom = t - gapAbove(n);
    }
  }
  // 取整到格点：逐列四舍五入并保证间距
  const y = new Map<string, number>();
  for (const layer of columns.flat()) {
    let floor = -Infinity;
    layer.forEach((n, i) => {
      const v = Math.max(roundTo(top.get(n.id)! - minTop, sp.grid), floor, 0);
      y.set(n.id, v);
      if (i + 1 < layer.length) floor = v + n.height + gapAbove(layer[i + 1]);
    });
  }
  const shift = Math.min(...[...y.values()]);
  const columnGap = ceilTo(sp.columnGap, sp.grid);
  const subGap = ceilTo(sp.columnGap / 2, sp.grid); // 同一层拆出的几列之间
  const offsets = new Map<string, { x: number; y: number }>();
  let x = 0,
    height = 0;
  for (const layer of columns.flatMap((parts) =>
    parts.map((col, j) => ({ col, last: j === parts.length - 1 })),
  )) {
    for (const n of layer.col) {
      const at = { x, y: y.get(n.id)! - shift };
      height = Math.max(height, at.y + n.height);
      const cluster = clusters.get(n.id);
      if (!cluster) {
        offsets.set(n.id, at);
        continue;
      }
      for (const [id, o] of cluster.offsets) offsets.set(id, { x: at.x + o.x, y: at.y + o.y });
    }
    x += Math.max(...layer.col.map((n) => n.width)) + (layer.last ? columnGap : subGap);
  }
  return { offsets, width: Math.max(0, x - columnGap), height, label: input.some((n) => n.label) };
}
