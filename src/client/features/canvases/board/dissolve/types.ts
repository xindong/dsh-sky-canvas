import type { Application, Container, Filter, Graphics, Texture } from "pixi.js";
import type { PixiBoard } from "pixiboardjs";
import type { NodeSnap } from "./geometry.ts";

export type RendererInternals = {
  entries?: Map<string, { node?: RawNode; view?: { displayObject?: Container } }>;
};
export type ConnectionLayerInternals = { entries?: Map<string, { view?: Graphics }> };

export type Stage = {
  board: PixiBoard;
  app: Application;
  renderer: RendererInternals;
  layer: Container;
  known: Map<string, NodeSnap>;
};

export type ActiveGhost = {
  display: Container;
  filterTarget?: Container;
  filter?: Filter;
  uniforms?: Record<string, number>;
  texture?: Texture;
  start: number;
  shrink: number;
};

export type ActiveMaterialize = {
  key: string;
  target: Container;
  filter: Filter;
  uniforms: Record<string, number>;
  start: number;
};

/** Node geometry as stored on the board. */
export type RawNode = NodeSnap & { visible?: boolean };
