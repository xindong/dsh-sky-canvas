import type { Application } from "pixi.js";
import type { PixiBoard } from "pixiboardjs";
import { DissolveController } from "./controller.ts";
import type { ConnectionLayerInternals, RendererInternals } from "./types.ts";

export type DissolveHolder = { current?: DissolveController; renderer?: unknown };
type Holder = DissolveHolder;
type Hookable = {
  apply: (update: unknown, change: unknown) => Promise<unknown>;
  rebuild: (snapshot: unknown) => unknown;
  createConnectionLayer: () => Promise<{
    upsert: (curve: { id: string }, opts?: unknown) => unknown;
  }>;
};

/** Wrap renderer entry points so the controller sees changes before views are destroyed. */
export function hookRenderer(renderer: unknown, holder: Holder) {
  holder.renderer = renderer;
  const r = renderer as unknown as Hookable;
  const apply = r.apply.bind(r);
  r.apply = async (update, change) => {
    holder.current?.beforeApply(change as never);
    const result = await apply(update, change);
    holder.current?.afterApply(change as never);
    return result;
  };
  const rebuild = r.rebuild.bind(r);
  r.rebuild = (snapshot) => {
    holder.current?.reset();
    return rebuild(snapshot);
  };
  const createLayer = r.createConnectionLayer.bind(r);
  r.createConnectionLayer = async () => {
    const layer = await createLayer();
    const upsert = layer.upsert.bind(layer);
    layer.upsert = (curve, opts) => {
      const result = upsert(curve, opts);
      holder.current?.onConnectionUpsert(layer as unknown as ConnectionLayerInternals, curve.id);
      return result;
    };
    return layer;
  };
}

export function attachDissolve(board: PixiBoard, app: unknown, holder: Holder) {
  const controller = new DissolveController(
    board,
    app as Application,
    holder.renderer as RendererInternals,
  );
  holder.current = controller;
  const off = (board.on as (name: string, fn: (event: { changeSet: never }) => void) => () => void)(
    "change",
    (event) => controller.handleChange(event.changeSet),
  );
  return () => {
    off();
    holder.current = undefined;
    controller.destroy();
  };
}
