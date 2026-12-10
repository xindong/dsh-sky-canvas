import type { PixiBoard } from "pixiboardjs";

export type NodeSnap = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
};
export type EdgeSnap = { id: string; source: string; target: string };
export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };
type Rect = { x: number; y: number; width: number; height: number };

function anchor(n: NodeSnap, right: boolean) {
  const lx = right ? n.width : 0;
  const ly = n.height * 0.5;
  const cos = Math.cos(n.rotation);
  const sin = Math.sin(n.rotation);
  return { x: n.x + lx * cos - ly * sin, y: n.y + lx * sin + ly * cos };
}

export function edgeBezier(source: NodeSnap, target: NodeSnap) {
  const a = anchor(source, true);
  const d = anchor(target, false);
  const dist = Math.max(48, Math.min(400, Math.abs(d.x - a.x) * 0.5));
  const b = {
    x: a.x + Math.cos(source.rotation) * dist,
    y: a.y + Math.sin(source.rotation) * dist,
  };
  const c = {
    x: d.x - Math.cos(target.rotation) * dist,
    y: d.y - Math.sin(target.rotation) * dist,
  };
  return { a, b, c, d };
}

export type Bezier = ReturnType<typeof edgeBezier>;

export function bezierBounds({ a, b, c, d }: Bezier): Bounds {
  return {
    minX: Math.min(a.x, b.x, c.x, d.x),
    maxX: Math.max(a.x, b.x, c.x, d.x),
    minY: Math.min(a.y, b.y, c.y, d.y),
    maxY: Math.max(a.y, b.y, c.y, d.y),
  };
}

export function overlaps(box: Bounds, view: Bounds): boolean {
  return !(
    box.maxX < view.minX ||
    box.minX > view.maxX ||
    box.maxY < view.minY ||
    box.minY > view.maxY
  );
}

export function visibleWorldBounds(board: PixiBoard, canvas: HTMLCanvasElement): Bounds {
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  const a = board.viewport.toWorld({ x: -64, y: -64 });
  const b = board.viewport.toWorld({ x: w + 64, y: h + 64 });
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  };
}

export function isNodeVisible(n: Rect, view: Bounds): boolean {
  const diag = Math.hypot(n.width, n.height);
  return (
    n.x + diag >= view.minX &&
    n.x - diag <= view.maxX &&
    n.y + diag >= view.minY &&
    n.y - diag <= view.maxY
  );
}

export function snapOf(raw: {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  zIndex?: number;
}): NodeSnap {
  return {
    id: raw.id,
    x: raw.x,
    y: raw.y,
    width: raw.width,
    height: raw.height,
    rotation: raw.rotation ?? 0,
    zIndex: raw.zIndex ?? 0,
  };
}
