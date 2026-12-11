import { type Application, Container } from "pixi.js";
import type { PixiBoard } from "pixiboardjs";
import type { EdgeSnap } from "./geometry.ts";
import { snapOf } from "./geometry.ts";
import { disposeGhost, spawnEdgeGhosts, spawnNodeGhosts } from "./ghosts.ts";
import { startEdgeMaterialize, startNodeMaterialize, stopMaterialize } from "./materialize.ts";
import { DISSOLVE_PARAMS, easeDissolve, easeMaterialize, easeShrink } from "./params.ts";
import type {
  ActiveGhost,
  ActiveMaterialize,
  ConnectionLayerInternals,
  RawNode,
  RendererInternals,
  Stage,
} from "./types.ts";

type Change = {
  origin?: string;
  label?: string;
  removedNodeIds?: readonly string[];
  addedNodeIds?: readonly string[];
};
const isLoad = (change: Change) => change.origin === "load" || change.label === "Load document";

/**
 * Voronoi dissolve for deleted nodes/edges and the reversed materialize for new ones.
 * Respects board.motion.reduced(); loads and canvas switches never animate.
 */
export class DissolveController {
  private readonly stage: Stage;
  private readonly ghosts = new Set<ActiveGhost>();
  private readonly materializing = new Map<string, ActiveMaterialize>();
  private readonly pendingEdges = new Set<string>();
  private knownEdges = new Map<string, EdgeSnap>();
  private frame = 0;
  private disposed = false;
  private loading = false;

  constructor(
    private readonly board: PixiBoard,
    private readonly app: Application,
    renderer: RendererInternals,
  ) {
    const layer = new Container();
    layer.zIndex = 1e6;
    layer.eventMode = "none";
    layer.sortableChildren = true;
    app.stage.sortableChildren = true;
    app.stage.addChild(layer);
    this.stage = { board, app, renderer, layer, known: new Map() };
    this.snapshot();
  }

  beginLoad() {
    this.loading = true;
    this.clearAll();
  }

  reset() {
    this.loading = false;
    this.clearAll();
    this.snapshot();
  }

  snapshot() {
    this.stage.known.clear();
    for (const raw of this.board.nodes.list() as unknown as RawNode[]) {
      if (raw.visible !== false) this.stage.known.set(raw.id, snapOf(raw));
    }
    this.knownEdges.clear();
    for (const e of this.board.connections.list()) {
      this.knownEdges.set(e.id, { id: e.id, source: e.source, target: e.target });
    }
  }

  /** Before the renderer destroys removed views: capture ghosts, register new edges. */
  beforeApply(change: Change) {
    if (this.disposed) return;
    if (this.loading || isLoad(change)) {
      this.clearAll();
      this.snapshot();
      return;
    }
    const animate = !this.board.motion.reduced();
    if (change.removedNodeIds?.length) {
      for (const id of change.removedNodeIds) stopMaterialize(this.materializing, `n:${id}`);
      if (animate) spawnNodeGhosts(this.stage, change.removedNodeIds, this.ghosts);
    }
    this.diffEdges(animate);
    this.snapshot();
    this.schedule();
  }

  /** After new node views exist: attach the materialize filter. */
  afterApply(change: Change) {
    if (this.disposed || this.loading || isLoad(change)) return;
    if (change.addedNodeIds?.length) this.materializeNodes(change.addedNodeIds);
  }

  materializeNodes(ids: readonly string[]) {
    if (this.disposed || this.loading || this.board.motion.reduced()) return;
    if (startNodeMaterialize(this.stage, ids, this.materializing)) this.schedule();
  }

  handleChange(change: Change) {
    if (this.disposed) return;
    if (this.loading || isLoad(change)) {
      this.clearAll();
      this.snapshot();
      return;
    }
    this.diffEdges(!this.board.motion.reduced());
    this.snapshot();
    this.schedule();
  }

  /** Called right after the connection layer upserts a curve, before its first frame. */
  onConnectionUpsert(layer: ConnectionLayerInternals, edgeId: string) {
    if (this.disposed || this.loading || this.board.motion.reduced()) return;
    if (!this.pendingEdges.delete(edgeId)) return;
    if (startEdgeMaterialize(this.stage, layer, edgeId, this.materializing)) this.schedule();
  }

  destroy() {
    this.disposed = true;
    this.clearAll();
    this.stage.layer.removeFromParent();
    this.stage.layer.destroy({ children: true });
    this.stage.known.clear();
    this.knownEdges.clear();
  }

  private diffEdges(animate: boolean) {
    const current = this.board.connections.list();
    const ids = new Set(current.map((e) => e.id));
    const removed: EdgeSnap[] = [];
    for (const [id, edge] of this.knownEdges) {
      if (ids.has(id)) continue;
      this.pendingEdges.delete(id);
      stopMaterialize(this.materializing, `e:${id}`);
      removed.push(edge);
    }
    if (animate && removed.length) spawnEdgeGhosts(this.stage, removed, this.ghosts);
    if (animate) {
      for (const edge of current) if (!this.knownEdges.has(edge.id)) this.pendingEdges.add(edge.id);
    }
  }

  private schedule() {
    if (this.frame || this.disposed || (!this.ghosts.size && !this.materializing.size)) return;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.frame = 0;
    if (this.disposed) return;
    const now = performance.now();
    for (const ghost of [...this.ghosts]) {
      if (ghost.start === 0) ghost.start = now;
      const raw = Math.min(1, (now - ghost.start) / DISSOLVE_PARAMS.duration);
      if (raw >= 1) {
        disposeGhost(ghost, this.ghosts);
        continue;
      }
      const progress = easeDissolve(raw);
      if (ghost.uniforms) ghost.uniforms.uProgress = progress;
      else ghost.display.alpha = 1 - progress;
      if (ghost.shrink > 0) {
        const s = 1 - ghost.shrink * easeShrink(raw);
        ghost.display.scale.set(s, s);
      }
    }
    for (const item of [...this.materializing.values()]) {
      if (item.target.destroyed) {
        stopMaterialize(this.materializing, item.key);
        continue;
      }
      if (item.start === 0) item.start = now;
      const raw = Math.min(1, (now - item.start) / DISSOLVE_PARAMS.materializeDuration);
      if (raw >= 1) {
        stopMaterialize(this.materializing, item.key);
        continue;
      }
      item.uniforms.uProgress = 1 - easeMaterialize(raw);
    }
    this.app.render();
    this.schedule();
  };

  private clearAll() {
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    for (const ghost of [...this.ghosts]) disposeGhost(ghost, this.ghosts);
    for (const key of [...this.materializing.keys()]) stopMaterialize(this.materializing, key);
    this.pendingEdges.clear();
  }
}
