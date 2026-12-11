import { createDissolveFilter } from "./filter.ts";
import {
  bezierBounds,
  edgeBezier,
  isNodeVisible,
  overlaps,
  snapOf,
  visibleWorldBounds,
} from "./geometry.ts";
import { MAX_MATERIALIZE_NODES } from "./params.ts";
import type { ActiveMaterialize, ConnectionLayerInternals, RawNode, Stage } from "./types.ts";

type Items = Map<string, ActiveMaterialize>;

export function stopMaterialize(items: Items, key: string) {
  const item = items.get(key);
  if (!item) return;
  items.delete(key);
  if (!item.target.destroyed && item.target.filters) {
    const rest = item.target.filters.filter((f) => f !== item.filter);
    item.target.filters = rest.length ? rest : null;
  }
  item.filter.destroy();
}

/** Attach the reversed shader to real node views; start=0 means "timed from the first tick". */
export function startNodeMaterialize(stage: Stage, ids: readonly string[], items: Items) {
  const view = visibleWorldBounds(stage.board, stage.app.canvas);
  const scale = Math.max(0.05, stage.board.viewport.get().scale);
  let count = 0;
  for (const id of ids) {
    if (count >= MAX_MATERIALIZE_NODES) break;
    const n = stage.board.nodes.get(id) as unknown as RawNode | undefined;
    if (!n || n.visible === false || n.width <= 0 || n.height <= 0 || !isNodeVisible(n, view))
      continue;
    const target = stage.renderer.entries?.get(id)?.view?.displayObject;
    if (!target || target.destroyed) continue;
    const key = `n:${id}`;
    // An explicit reveal after import may follow the renderer's incremental-add hook.
    // Keep the running animation when both calls address the same view.
    if (items.get(key)?.target === target) continue;
    stopMaterialize(items, key);
    const { filter, uniforms } = createDissolveFilter(
      n.width * scale,
      n.height * scale,
      Math.random() * 100,
      { padding: 6, initialProgress: 1 },
    );
    target.filters = [...(target.filters ?? []), filter];
    items.set(key, { key, target, filter, uniforms, start: 0 });
    count++;
  }
  if (count > 0) stage.app.render();
  return count;
}

export function startEdgeMaterialize(
  stage: Stage,
  layer: ConnectionLayerInternals,
  edgeId: string,
  items: Items,
) {
  const view = layer.entries?.get(edgeId)?.view;
  if (!view || view.destroyed) return false;
  const edge = stage.board.connections.get(edgeId);
  const src = edge ? (stage.board.nodes.get(edge.source) as unknown as RawNode) : undefined;
  const dst = edge ? (stage.board.nodes.get(edge.target) as unknown as RawNode) : undefined;
  if (!src || !dst) return false;
  const box = bezierBounds(edgeBezier(snapOf(src), snapOf(dst)));
  if (!overlaps(box, visibleWorldBounds(stage.board, stage.app.canvas))) return false;
  const scale = Math.max(0.05, stage.board.viewport.get().scale);
  const key = `e:${edgeId}`;
  stopMaterialize(items, key);
  const { filter, uniforms } = createDissolveFilter(
    Math.max(16, (box.maxX - box.minX) * scale),
    Math.max(16, (box.maxY - box.minY) * scale),
    Math.random() * 100,
    { padding: 10, glowWidth: 0.09, initialProgress: 1 },
  );
  view.filters = [filter];
  items.set(key, { key, target: view, filter, uniforms, start: 0 });
  return true;
}
