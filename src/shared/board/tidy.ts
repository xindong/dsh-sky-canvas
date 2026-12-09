// Source: sky-canvas/packages/protocol/src/tidy.ts (MIT).
import { connectedComponents, type LayoutEdge } from "pixiboardjs/core";
import { type GraphNode, layoutGraph } from "./tidyGraph.ts";
import {
  bestShelf,
  ceilTo,
  type PackItem,
  type PackSpacing,
  type Placed,
  skyline,
} from "./tidyPack.ts";

export type TidyEdge = LayoutEdge;
export type TidyNodeLike = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  locked?: boolean;
  visible?: boolean;
};
export type TidyArea = { x?: number; y?: number; width: number; height: number };
export type TidyPlaced = { id: string; x: number; y: number };
export type TidyMove = { id: string; from: { x: number; y: number }; to: { x: number; y: number } };

const LABELLED_TYPES = new Set([
  "image",
  "video",
  "audio",
  "model",
  "html",
  "markdown",
  "text-file",
  "file",
]);
const hasTopLabel = (type: string) => LABELLED_TYPES.has(type);

/**
 * 整理：把节点排成一块，复位后尽量显示得大、空白少。
 *
 * - 范围：选中了 2 个以上节点就只整理选中的，否则整理全部；锁定或隐藏的节点不动。
 * - 有连线的组（tidyGraph.ts）：来源在左、目标在右分层；只连着同一个节点的一批叶子（扇入 / 扇出）
 *   折成接近正方形的网格；每个节点顶边对齐它连着的节点，不再整列居中。
 * - 没有连线的节点：按原来的阅读顺序（先上后下、同一行从左到右）逐行排成一块，相对顺序不乱。
 * - 拼块（tidyPack.ts 的 skyline）：各组和没连线的那一块按高度从高到低放，小块填进大块旁边、下方的空处。
 * - 比例：所有「选哪种排法」都按复位后能显示多大来选（可见区域的宽高比，没有可见区域时按 1:1），一样大时取面积小的。
 * - 位置：整理后的整块左上角对齐原来这批节点的左上角。
 * - 行距：媒体节点上方有名称标签（固定屏幕高度），缩小看时会压到上一行；按整理后复位的缩放比例
 *   估算标签在画布里占多高，加进下方是媒体节点处的行距。排得越紧凑、复位缩放越大，标签占的就越少；
 *   先按默认行距排一次，再按估出的缩放重排，最多三轮，行距不再变化就停。
 * - 网格：不管背景网格和吸附开没开，整理后每个节点的左上角都落在最小格距 GRID（12，与背景点阵最细的一级一致）的格点上。
 *   节点尺寸本身不变；不随复位后的缩放换用更大的格距（节点多、缩得小时格距会到 48、96，间距会被撑得很大）。
 * 一次事务，可撤销。
 */
const GAP = 40,
  LABEL = 28,
  COLUMN_GAP = 120,
  BLOCK_GAP = 80;
/** 格距（世界坐标），与背景点阵最细的一级一致（SDK GRID_DEFAULTS.size） */
const GRID = 12;
/** 标签折算出的行距上限 */
const MAX_ROW_GAP = 240;

function readingOrder(list: readonly TidyNodeLike[]): TidyNodeLike[] {
  if (list.length < 2) return [...list];
  const heights = list.map((n) => n.height).sort((a, b) => a - b);
  const band = Math.max(1, heights[Math.floor(heights.length / 2)] / 2); // 中位高度的一半算“同一行”
  return [...list].sort(
    (a, b) => Math.floor(a.y / band) - Math.floor(b.y / band) || a.x - b.x || a.y - b.y,
  );
}

type Layout = { placed: Placed[]; width: number; height: number };

function pack(
  list: readonly TidyNodeLike[],
  edges: readonly TidyEdge[],
  rowGap: number,
  aspect: number,
): Layout {
  const sp: PackSpacing = { gap: GAP, rowGap, grid: GRID };
  const ordered = readingOrder(list);
  const order = new Map(ordered.map((n, i) => [n.id, i]));
  const groups = connectedComponents(ordered, edges).map((group) =>
    layoutGraph(
      group.map(
        (n): GraphNode => ({
          id: n.id,
          width: ceilTo(n.width, GRID),
          height: ceilTo(n.height, GRID),
          label: hasTopLabel(n.type),
          order: order.get(n.id)!,
        }),
      ),
      edges,
      { ...sp, columnGap: COLUMN_GAP, aspect },
    ),
  );
  const grouped = new Set(groups.flatMap((g) => [...g.offsets.keys()]));
  const loose = ordered.filter((n) => !grouped.has(n.id));
  const looseBlock = bestShelf(
    loose.map((n) => ({ id: n.id, width: n.width, height: n.height, label: hasTopLabel(n.type) })),
    sp,
    aspect,
  );

  const blocks: PackItem[] = groups.map((g, i) => ({
    id: `group:${i}`,
    width: g.width,
    height: g.height,
    label: g.label,
  }));
  if (loose.length)
    blocks.push({
      id: "loose",
      width: looseBlock.width,
      height: looseBlock.height,
      label: loose.some((n) => hasTopLabel(n.type)),
    });
  const layout = skyline(blocks, sp, aspect, BLOCK_GAP);

  const placed: Placed[] = [];
  for (const p of layout.placed) {
    if (p.id === "loose") {
      for (const q of looseBlock.placed) placed.push({ id: q.id, x: p.x + q.x, y: p.y + q.y });
      continue;
    }
    for (const [id, o] of groups[Number(p.id.slice(6))].offsets)
      placed.push({ id, x: p.x + o.x, y: p.y + o.y });
  }
  return { placed, width: layout.width, height: layout.height };
}

/** 排版（相对坐标，左上角为原点，每个节点的左上角都在格点上）。返回所用的格距，调用方用它把整块起点也对齐到格点。 */
export function tidyLayout(
  list: readonly TidyNodeLike[],
  area?: TidyArea,
  edges: readonly TidyEdge[] = [],
): { placed: Placed[]; step: number } {
  const aspect = area ? area.width / Math.max(1, area.height) : 1;
  let rowGap = GAP + LABEL;
  let result = pack(list, edges, rowGap, aspect);
  if (area) {
    for (let round = 0; round < 3; round++) {
      // 复位后的缩放（最大 100%）下，标签占的画布高度 = LABEL / 缩放
      const scale = Math.max(
        0.05,
        Math.min(
          1,
          area.width / Math.max(1, result.width),
          area.height / Math.max(1, result.height),
        ),
      );
      const next = Math.min(MAX_ROW_GAP, ceilTo(GAP + LABEL / scale, GRID));
      if (next === rowGap) break;
      rowGap = next;
      result = pack(list, edges, rowGap, aspect);
    }
  }
  return { placed: result.placed, step: GRID };
}

/** 根据目标节点与连线算出最终绝对坐标移动方案（跳过锁定与隐藏节点；少于 2 个返回空） */
export function planTidyMoves(
  allNodes: readonly TidyNodeLike[],
  options: { targetIds?: readonly string[]; edges?: readonly TidyEdge[]; area?: TidyArea } = {},
): TidyMove[] {
  const movable = allNodes.filter((n) => !n.locked && n.visible !== false);
  const selected = options.targetIds?.length ? new Set(options.targetIds) : undefined;
  const targets =
    selected && selected.size >= 2 ? movable.filter((n) => selected.has(n.id)) : movable;
  if (targets.length < 2) return [];
  const { placed, step } = tidyLayout(targets, options.area, options.edges ?? []);
  const origin = {
    x: Math.round(Math.min(...targets.map((n) => n.x)) / step) * step,
    y: Math.round(Math.min(...targets.map((n) => n.y)) / step) * step,
  };
  const byId = new Map(targets.map((n) => [n.id, n]));
  return placed.map((p) => ({
    id: p.id,
    from: { x: byId.get(p.id)!.x, y: byId.get(p.id)!.y },
    to: { x: origin.x + p.x, y: origin.y + p.y },
  }));
}
