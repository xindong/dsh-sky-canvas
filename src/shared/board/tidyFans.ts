// Source: sky-canvas/packages/protocol/src/tidyGraph.ts (MIT).
/**
 * 整理的「连线」部分：一组相连的节点怎么排（插件内实现，不改 SDK 的 layoutLayered）。
 *
 * 1. 扇入 / 扇出折成网格：只连着同一个节点、自己没有别的连线的节点（叶子）有 FAN_MIN 个以上时，
 *    按阅读顺序排成接近正方形的一块网格，当成一个大节点参与分层。避免几十个来源叠成一根长柱。
 * 2. 分层：来源在左、目标在右（环里的回边忽略）；最长路径分层后，把没有来源的节点往右拉到紧挨它的目标，
 *    不让它们都挤在第一列、连线跨好几列。层内顺序先按阅读顺序，再做几轮重心排序减少交叉。
 * 3. 拆列：一层叠起来超过高度上限时，按层内顺序切成几列并排（上限取最高的节点，和按可见区域比例
 *    把这组摆成一块时的理想高度，两者取大）。避免一张长截图和一篇大文档落在同一层时上下叠成一根柱子。
 * 4. 纵向位置：每个节点的顶边尽量和它连着的节点顶边对齐（上下来回扫几轮），同一列内保持顺序、互不重叠，
 *    一列里多个节点的位置用保序回归一次求出（总偏移最小）。不再整列居中，主链拉成一条水平线、分支挂在旁边。
 *    最后每列从下往上收进总高度上限：对齐会把特别高的节点挂得很低、撑高整块，这时宁可不对齐。
 * 5. 网格：节点占位宽高、列距、行距都向上取整到格距，纵向位置最后逐列取整到格点，并保证不重叠。
 */
import type { LayoutEdge } from "pixiboardjs/core";
import { bestShelf, ceilTo, type PackSpacing } from "./tidyPack.ts";

/** 宽高已向上取整到格距；order：阅读顺序（越小越靠前） */
export type GraphNode = {
  id: string;
  width: number;
  height: number;
  label: boolean;
  order: number;
};
export type GraphBlock = {
  offsets: Map<string, { x: number; y: number }>;
  width: number;
  height: number;
  label: boolean;
};
/** columnGap：层与层之间的列距；aspect：可见区域宽高比，用来估算一列最多叠多高 */
export type GraphSpacing = PackSpacing & { columnGap: number; aspect: number };

/** 叶子数达到这个数才折成网格；更少时照常分层 */
export const FAN_MIN = 4;
const FAN_PREFIX = "\u0000fan:";

const key = (s: string, t: string) => `${s}\u0000${t}`;

/** 去掉自环、重复、端点不在本组的连线 */
export function cleanEdges(ids: Set<string>, edges: readonly LayoutEdge[]): LayoutEdge[] {
  const seen = new Set<string>();
  const out: LayoutEdge[] = [];
  for (const e of edges) {
    if (
      e.source === e.target ||
      !ids.has(e.source) ||
      !ids.has(e.target) ||
      seen.has(key(e.source, e.target))
    )
      continue;
    seen.add(key(e.source, e.target));
    out.push({ source: e.source, target: e.target });
  }
  return out;
}

/** 扇入 / 扇出折成网格：返回替换后的节点、连线，以及每个网格块的成员排版 */
export function collapseFans(
  nodes: readonly GraphNode[],
  edges: readonly LayoutEdge[],
  sp: GraphSpacing,
) {
  const neighbors = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    const s = neighbors.get(a) ?? new Set<string>();
    s.add(b);
    neighbors.set(a, s);
  };
  for (const e of edges) {
    link(e.source, e.target);
    link(e.target, e.source);
  }
  const outgoing = new Set(edges.map((e) => key(e.source, e.target)));
  // 叶子按（中心节点，方向）分组；叶子既指向中心又被中心指向时按扇入算
  const fans = new Map<string, GraphNode[]>();
  for (const n of nodes) {
    const list = neighbors.get(n.id);
    if (!list || list.size !== 1) continue;
    const hub = [...list][0];
    if (neighbors.get(hub)!.size === 1) continue; // 两个节点互连：都不算叶子
    const dir = outgoing.has(key(n.id, hub)) ? "in" : "out";
    const k = key(hub, dir);
    fans.set(k, [...(fans.get(k) ?? []), n]);
  }
  const clusters = new Map<string, GraphBlock>();
  const replaced = new Map<string, string>(); // 叶子 → 网格块
  const virtual: GraphNode[] = [];
  let index = 0;
  for (const members of fans.values()) {
    if (members.length < FAN_MIN) continue;
    const id = `${FAN_PREFIX}${index++}`;
    const ordered = [...members].sort((a, b) => a.order - b.order);
    const packed = bestShelf(ordered, sp, 1);
    const offsets = new Map(packed.placed.map((p) => [p.id, { x: p.x, y: p.y }]));
    const label = ordered.some((m) => m.label);
    clusters.set(id, { offsets, width: packed.width, height: packed.height, label });
    for (const m of ordered) replaced.set(m.id, id);
    virtual.push({
      id,
      width: ceilTo(packed.width, sp.grid),
      height: ceilTo(packed.height, sp.grid),
      label,
      order: ordered[0].order,
    });
  }
  if (!clusters.size) return { nodes: [...nodes], edges: [...edges], clusters };
  const mapped = edges.map((e) => ({
    source: replaced.get(e.source) ?? e.source,
    target: replaced.get(e.target) ?? e.target,
  }));
  const all = [...nodes.filter((n) => !replaced.has(n.id)), ...virtual];
  return { nodes: all, edges: cleanEdges(new Set(all.map((n) => n.id)), mapped), clusters };
}

/** 保序回归（带权）：在 q 单调不减的约束下，让 Σw(q - t)² 最小 */
export function isotonic(target: readonly number[], weight: readonly number[]): number[] {
  const blocks: Array<{ sum: number; w: number; n: number }> = [];
  target.forEach((t, i) => {
    blocks.push({ sum: t * weight[i], w: weight[i], n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1],
        a = blocks[blocks.length - 2];
      if (a.sum / a.w <= b.sum / b.w) break;
      blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, w: a.w + b.w, n: a.n + b.n });
    }
  });
  return blocks.flatMap((b) => Array<number>(b.n).fill(b.sum / b.w));
}
