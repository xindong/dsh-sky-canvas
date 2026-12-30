// Source: sky-canvas/packages/protocol/src/tidy.ts (MIT).
import { connectedComponents, type LayoutEdge } from "pixiboardjs/core";
import { frameBox } from "./frames.ts";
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
  parentId?: string;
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
export type TidyMove = {
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  size?: { width: number; height: number };
};

const LABELLED = "image,video,audio,model,html,markdown,text-file,file,frame";
const LABELLED_TYPES = new Set(LABELLED.split(","));
const hasTopLabel = (type: string) => LABELLED_TYPES.has(type);
const GAP = 40,
  LABEL = 28,
  COLUMN_GAP = 120,
  BLOCK_GAP = 80,
  GRID = 12,
  MAX_ROW_GAP = 240;

function readingOrder(list: readonly TidyNodeLike[]): TidyNodeLike[] {
  if (list.length < 2) return [...list];
  const heights = list.map((n) => n.height).sort((a, b) => a - b);
  const band = Math.max(1, heights[Math.floor(heights.length / 2)] / 2);
  return [...list].sort(
    (a, b) => Math.floor(a.y / band) - Math.floor(b.y / band) || a.x - b.x || a.y - b.y,
  );
}

function pack(
  list: readonly TidyNodeLike[],
  edges: readonly TidyEdge[],
  rowGap: number,
  aspect: number,
) {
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
          order: order.get(n.id) ?? 0,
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

export function planTidyMoves(
  allNodes: readonly TidyNodeLike[],
  options: {
    targetIds?: readonly string[];
    frameId?: string;
    edges?: readonly TidyEdge[];
    area?: TidyArea;
  } = {},
): TidyMove[] {
  const children = new Map<string, TidyNodeLike[]>();
  for (const n of allNodes) if (n.type === "frame") children.set(n.id, []);
  for (const n of allNodes) if (n.parentId) children.get(n.parentId)?.push(n);
  const selected =
    options.targetIds && options.targetIds.length >= 2 ? new Set(options.targetIds) : undefined;
  const picked = selected ? allNodes.filter((n) => selected.has(n.id)) : [];
  const scope =
    options.frameId ??
    (picked.length && picked.every((n) => n.parentId === picked[0].parentId)
      ? picked[0].parentId
      : undefined);
  const roots = new Set(picked.map((n) => n.parentId ?? n.id));
  const movable = (n: TidyNodeLike) => !n.locked && n.visible !== false;
  const targets = scope
    ? (children.get(scope) ?? []).filter(
        (n) => movable(n) && (options.frameId || !selected || selected.has(n.id)),
      )
    : allNodes
        .filter(
          (n) =>
            !n.parentId &&
            movable(n) &&
            (!selected || roots.has(n.id)) &&
            !children.get(n.id)?.some((c) => c.locked),
        )
        .map((n) => (n.type === "frame" ? { ...n, ...frameBox(n, children.get(n.id) ?? []) } : n));
  if (targets.length < 2) return [];
  const { placed, step } = tidyLayout(targets, options.area, options.edges ?? []);
  const origin = {
    x: Math.round(Math.min(...targets.map((n) => n.x)) / step) * step,
    y: Math.round(Math.min(...targets.map((n) => n.y)) / step) * step,
  };
  const original = new Map(allNodes.map((n) => [n.id, n]));
  const byId = new Map(targets.map((n) => [n.id, n]));
  return placed.flatMap((p) => {
    const root = byId.get(p.id);
    if (!root) return [];
    const dx = origin.x + p.x - root.x,
      dy = origin.y + p.y - root.y;
    return [root, ...(children.get(root.id) ?? [])].map((n) => {
      const prev = original.get(n.id) ?? n;
      const resized = prev.width !== n.width || prev.height !== n.height;
      return {
        id: n.id,
        from: { x: prev.x, y: prev.y },
        to: { x: n.x + dx, y: n.y + dy },
        ...(resized ? { size: { width: n.width, height: n.height } } : {}),
      };
    });
  });
}
