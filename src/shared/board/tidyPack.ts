// Source: sky-canvas/packages/protocol/src/tidyPack.ts (MIT).
/**
 * 整理的「打包」部分：把若干矩形排成一块，不关心连线。
 *
 * - shelf / bestShelf：按给定顺序逐行排（行内顶对齐），用于没有连线的节点和扇入/扇出折成的网格，保证阅读顺序不乱。
 * - skyline：把若干整块（有连线的组、没连线节点排成的那一块）拼起来，大块先放，小块填进大块旁边和下方的空处。
 *
 * 评分都按「复位后能显示多大」：可见区域宽高比为 aspect 时，整块的 max(宽 / aspect, 高) 越小，复位后缩放越大；
 * 一样大时取面积更小（空隙更少）的。
 */

/** 向上 / 向下 / 四舍五入取整到 grid 的整数倍（grid ≤ 1 不处理） */
export const ceilTo = (v: number, grid: number) =>
  grid > 1 ? Math.ceil(v / grid - 1e-9) * grid : v;
export const floorTo = (v: number, grid: number) =>
  grid > 1 ? Math.floor(v / grid + 1e-9) * grid : v;
export const roundTo = (v: number, grid: number) => (grid > 1 ? Math.round(v / grid) * grid : v);

/** label：上方有名称标签（媒体节点，或含媒体节点的一块），上方要多留标签的高度 */
export type PackItem = { id: string; width: number; height: number; label: boolean };
export type Placed = { id: string; x: number; y: number };
export type Packed = { placed: Placed[]; width: number; height: number };
/** gap：同行 / 同列相邻的最小间距；rowGap：下方是带标签的项时的行距（gap + 标签高度）；grid：格距 */
export type PackSpacing = { gap: number; rowGap: number; grid: number };

/** 复位后显示大小的评分（越小越好），面积做次要比较 */
export function fitScore(width: number, height: number, aspect: number): number {
  return Math.max(width / Math.max(0.01, aspect), height) + (width * height) / 1e15;
}

/**
 * 按行排；每个项的起点（以及每行的起点）向上取整到格点，所以间距只比 gap / 行距多出不到一格。
 * 行距：只有这一行里有带名称标签的项时，才在它上方留出标签的高度（rowGap）；否则只留 gap。
 */
export function shelf(list: readonly PackItem[], limit: number, sp: PackSpacing): Packed {
  const rows: Array<{ items: Array<{ id: string; x: number }>; height: number; label: boolean }> =
    [];
  let x = 0,
    width = 0;
  for (const n of list) {
    let row = rows[rows.length - 1];
    if (!row || (x > 0 && x + n.width > limit)) {
      row = { items: [], height: 0, label: false };
      rows.push(row);
      x = 0;
    }
    row.items.push({ id: n.id, x });
    row.height = Math.max(row.height, n.height);
    row.label ||= n.label;
    width = Math.max(width, x + n.width);
    x = ceilTo(x + n.width + sp.gap, sp.grid);
  }
  const placed: Placed[] = [];
  let y = 0;
  rows.forEach((row, i) => {
    if (i > 0) {
      const prev = rows[i - 1];
      y = ceilTo(y + prev.height + (row.label ? sp.rowGap : sp.gap), sp.grid);
    }
    for (const item of row.items) placed.push({ id: item.id, x: item.x, y });
  });
  return { placed, width, height: rows.length ? y + rows[rows.length - 1].height : 0 };
}

/** 逐个尝试「前 k 个排一行」的行宽上限（覆盖从 1 列到全部一行），取复位后显示最大的排法 */
export function bestShelf(items: readonly PackItem[], sp: PackSpacing, aspect: number): Packed {
  if (!items.length) return { placed: [], width: 0, height: 0 };
  const candidates = new Set<number>();
  let start = 0;
  for (const n of items) {
    candidates.add(start + n.width);
    start = ceilTo(start + n.width + sp.gap, sp.grid);
  }
  let best: Packed | undefined,
    bestScore = Infinity;
  for (const limit of candidates) {
    const layout = shelf(items, limit, sp);
    const score = fitScore(layout.width, layout.height, aspect);
    if (score < bestScore - 1e-9) {
      bestScore = score;
      best = layout;
    }
  }
  return best!;
}

type Rect = { x: number; y: number; width: number; height: number };

/**
 * 「最低最左」放置：按高度从高到低逐块放，每块在宽度上限内找能放下的最低位置（同样低取最左）。
 * 候选横坐标：0 和每个已放块的右边 + 间距。块之间横向至少隔 blockGap；
 * 纵向至少隔 blockGap，下方块带名称标签时再加标签高度（rowGap - gap）。
 */
function skylineAt(
  sorted: readonly PackItem[],
  limit: number,
  sp: PackSpacing,
  blockGap: number,
): Packed {
  const rects: Rect[] = [];
  const placed: Placed[] = [];
  let width = 0,
    height = 0;
  for (const b of sorted) {
    const vGap = blockGap + (b.label ? Math.max(0, sp.rowGap - sp.gap) : 0);
    const xs = [...new Set([0, ...rects.map((r) => ceilTo(r.x + r.width + blockGap, sp.grid))])]
      .filter((x) => x === 0 || x + b.width <= limit)
      .sort((a, c) => a - c);
    let best: { x: number; y: number } | undefined;
    for (const x of xs) {
      let y = 0;
      for (const r of rects) {
        if (x < r.x + r.width + blockGap && r.x < x + b.width + blockGap)
          y = Math.max(y, ceilTo(r.y + r.height + vGap, sp.grid));
      }
      if (!best || y < best.y) best = { x, y };
    }
    const at = best ?? { x: 0, y: 0 };
    rects.push({ ...at, width: b.width, height: b.height });
    placed.push({ id: b.id, ...at });
    width = Math.max(width, at.x + b.width);
    height = Math.max(height, at.y + b.height);
  }
  return { placed, width, height };
}

/** 把若干整块拼成一块：逐个尝试宽度上限，取复位后显示最大的 */
export function skyline(
  blocks: readonly PackItem[],
  sp: PackSpacing,
  aspect: number,
  blockGap: number,
): Packed {
  if (!blocks.length) return { placed: [], width: 0, height: 0 };
  if (blocks.length === 1)
    return {
      placed: [{ id: blocks[0].id, x: 0, y: 0 }],
      width: blocks[0].width,
      height: blocks[0].height,
    };
  const sorted = blocks
    .map((b, i) => ({ b, i }))
    .sort((p, q) => q.b.height - p.b.height || q.b.width - p.b.width || p.i - q.i)
    .map((p) => p.b);
  const widest = Math.max(...sorted.map((b) => b.width));
  const candidates = new Set<number>([widest]);
  let run = 0;
  for (const b of sorted) {
    run = run ? ceilTo(run + blockGap, sp.grid) + b.width : b.width;
    candidates.add(Math.max(widest, run));
  }
  let best: Packed | undefined,
    bestScore = Infinity;
  for (const limit of [...candidates].sort((a, c) => a - c)) {
    const layout = skylineAt(sorted, limit, sp, blockGap);
    const score = fitScore(layout.width, layout.height, aspect);
    if (score < bestScore - 1e-9) {
      bestScore = score;
      best = layout;
    }
  }
  return best!;
}
