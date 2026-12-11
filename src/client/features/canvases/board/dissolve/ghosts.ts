import { Container, Graphics, Rectangle, Sprite, type Texture } from "pixi.js";
import { createDissolveFilter } from "./filter.ts";
import {
  bezierBounds,
  type EdgeSnap,
  edgeBezier,
  isNodeVisible,
  overlaps,
  snapOf,
  visibleWorldBounds,
} from "./geometry.ts";
import { DISSOLVE_PARAMS, MAX_EDGE_GHOSTS, MAX_NODE_GHOSTS, MAX_SNAPSHOT_EDGE } from "./params.ts";
import { themeColor } from "./theme.ts";
import type { ActiveGhost, Stage } from "./types.ts";

/** Capture GPU textures of removed nodes before the renderer destroys their views. */
export function spawnNodeGhosts(stage: Stage, ids: readonly string[], ghosts: Set<ActiveGhost>) {
  const view = visibleWorldBounds(stage.board, stage.app.canvas);
  const scale = Math.max(0.05, stage.board.viewport.get().scale);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let silhouetteColor: number | undefined;
  let count = [...ghosts].filter((ghost) => ghost.texture).length;
  for (const id of ids) {
    // Renderer updates are queued. Use the geometry of the view about to be destroyed,
    // even if later edits have already advanced the live document.
    const entry = stage.renderer.entries?.get(id);
    const rendered = entry?.node;
    if (rendered?.visible === false) continue;
    const snap = rendered ? snapOf(rendered) : stage.known.get(id);
    if (!snap || snap.width <= 0 || snap.height <= 0 || !isNodeVisible(snap, view)) continue;
    const displayObject = entry?.view?.displayObject;
    let texture: Texture | undefined;
    if (count < MAX_NODE_GHOSTS && displayObject && !displayObject.destroyed) {
      const maxEdge = Math.max(snap.width, snap.height, 1);
      const resolution = Math.max(
        0.25,
        Math.min(dpr * Math.max(0.6, Math.min(2, scale)), MAX_SNAPSHOT_EDGE / maxEdge),
      );
      try {
        texture = stage.app.renderer.generateTexture({
          target: displayObject,
          frame: new Rectangle(0, 0, snap.width, snap.height),
          resolution,
          antialias: true,
        });
      } catch {
        // A lightweight silhouette can still animate when a snapshot is unavailable.
      }
    }
    // Pivot on the holder keeps the centre fixed while rotating and shrinking.
    const holder = new Container();
    holder.pivot.set(snap.width * 0.5, snap.height * 0.5);
    const cos = Math.cos(snap.rotation);
    const sin = Math.sin(snap.rotation);
    holder.position.set(
      snap.x + snap.width * 0.5 * cos - snap.height * 0.5 * sin,
      snap.y + snap.width * 0.5 * sin + snap.height * 0.5 * cos,
    );
    holder.rotation = snap.rotation;
    holder.zIndex = snap.zIndex + 10;
    let effect: Pick<ActiveGhost, "filter" | "uniforms" | "filterTarget"> | undefined;
    if (texture) {
      const sprite = new Sprite(texture);
      sprite.width = snap.width;
      sprite.height = snap.height;
      const { filter, uniforms } = createDissolveFilter(
        snap.width * scale,
        snap.height * scale,
        Math.random() * 100,
        { padding: 6 },
      );
      sprite.filters = [filter];
      holder.addChild(sprite);
      effect = { filter, uniforms, filterTarget: sprite };
      count++;
    } else {
      silhouetteColor ??= themeColor("--sky-select", 0x262626);
      const silhouette = new Graphics()
        .roundRect(0, 0, snap.width, snap.height, 6)
        .fill({ color: silhouetteColor, alpha: 0.18 });
      holder.addChild(silhouette);
    }
    stage.layer.addChild(holder);
    ghosts.add({
      display: holder,
      ...effect,
      texture,
      start: 0,
      shrink: DISSOLVE_PARAMS.shrink,
    });
  }
}

/** Draw every removed visible connection into one graphics sharing one filter. */
export function spawnEdgeGhosts(
  stage: Stage,
  removed: readonly EdgeSnap[],
  ghosts: Set<ActiveGhost>,
) {
  const view = visibleWorldBounds(stage.board, stage.app.canvas);
  const curves: Array<ReturnType<typeof edgeBezier>> = [];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const edge of removed) {
    if (curves.length >= MAX_EDGE_GHOSTS) break;
    const src = stage.known.get(edge.source);
    const dst = stage.known.get(edge.target);
    if (!src || !dst) continue;
    const bez = edgeBezier(src, dst);
    const box = bezierBounds(bez);
    if (!overlaps(box, view)) continue;
    curves.push(bez);
    minX = Math.min(minX, box.minX);
    minY = Math.min(minY, box.minY);
    maxX = Math.max(maxX, box.maxX);
    maxY = Math.max(maxY, box.maxY);
  }
  if (!curves.length) return 0;
  const scale = Math.max(0.05, stage.board.viewport.get().scale);
  const g = new Graphics();
  g.position.set(minX, minY);
  g.zIndex = -10; // below node ghosts, like the real layer order
  for (const { a, b, c, d } of curves) {
    g.moveTo(a.x - minX, a.y - minY).bezierCurveTo(
      b.x - minX,
      b.y - minY,
      c.x - minX,
      c.y - minY,
      d.x - minX,
      d.y - minY,
    );
  }
  g.stroke({ width: 2.5, color: themeColor("--sky-select", 0x262626), alpha: 1, cap: "round" });
  const { filter, uniforms } = createDissolveFilter(
    Math.max(16, (maxX - minX) * scale),
    Math.max(16, (maxY - minY) * scale),
    Math.random() * 100,
    { padding: 10, glowWidth: 0.09 },
  );
  g.filters = [filter];
  stage.layer.addChild(g);
  ghosts.add({
    display: g,
    filterTarget: g,
    filter,
    uniforms,
    start: performance.now(),
    shrink: 0, // edges dissolve in place so their ends stay attached
  });
  return curves.length;
}

export function disposeGhost(ghost: ActiveGhost, ghosts: Set<ActiveGhost>) {
  ghosts.delete(ghost);
  if (ghost.filterTarget) ghost.filterTarget.filters = null;
  ghost.display.removeFromParent();
  ghost.display.destroy({ children: true });
  ghost.filter?.destroy();
  ghost.texture?.destroy(true);
}
