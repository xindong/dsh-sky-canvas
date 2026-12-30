import { expect, test } from "bun:test";
import type { PixiBoard } from "pixiboardjs";
import type { TextEditorController } from "pixiboardjs/browser";
import { createBoardCore } from "pixiboardjs/core";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import type { Run } from "../../../../shared/schemas/workflow.ts";
import type { ReadyBoard } from "../../canvases/BoardSurface.tsx";
import { createCommands } from "../../canvases/board/commands.ts";
import { buildMenuItems } from "../../canvases/menuItems.ts";
import {
  computeBusySets,
  isNodeFlowBusy,
  matchScopeRun,
  runProgress,
} from "../../workflows/useActiveRuns.ts";
import { outputAssetKeys, outputCoverPosition, switchNodeCover } from "./pagination.ts";

function makeBoard() {
  return createBoardCore({ nodeTypes: createNodeTypeRegistry() }) as unknown as PixiBoard;
}

test("outputAssetKeys sorts numerically and switchNodeCover updates primary, preview, coverIndex, and outputMeta", () => {
  const board = makeBoard();
  board.nodes.create({
    id: "gen",
    type: "processing",
    x: 0,
    y: 0,
    width: 240,
    height: 180,
    assetRefs: {
      "output:10": { assetId: "asset-10", variant: "original" },
      "output:0": { assetId: "asset-0", variant: "original" },
      "output:2": { assetId: "asset-2", variant: "original" },
      primary: { assetId: "asset-0", variant: "original" },
      preview: { assetId: "asset-0", variant: "preview" },
    },
    props: {
      status: "succeeded",
      name: "zero.png",
      outputMeta: {
        "asset-0": { name: "zero.png", mimeType: "image/png", size: 100, width: 64, height: 64 },
        "asset-2": { name: "two.webp", mimeType: "image/webp", size: 250, width: 120, height: 80 },
      },
    },
  });
  const initial = board.nodes.get("gen");
  expect(outputAssetKeys(initial?.assetRefs)).toEqual(["output:0", "output:2", "output:10"]);
  expect(outputCoverPosition(initial)).toEqual({
    index: 0,
    total: 3,
    keys: ["output:0", "output:2", "output:10"],
  });

  switchNodeCover(board, "gen", 1);
  const after = board.nodes.get("gen");
  expect(after?.assetRefs?.primary).toEqual({ assetId: "asset-2", variant: "original" });
  expect(after?.assetRefs?.preview).toEqual({ assetId: "asset-2", variant: "preview" });
  expect(after?.props).toMatchObject({
    coverIndex: 1,
    name: "two.webp",
    mimeType: "image/webp",
    size: 250,
    intrinsicWidth: 120,
    intrinsicHeight: 80,
  });
  expect(outputCoverPosition(after).index).toBe(1);
});

test("computeBusySets, isNodeFlowBusy, matchScopeRun, and runProgress reflect active workflow runs", () => {
  const board = makeBoard();
  board.nodes.create({ id: "f1", type: "frame", x: 0, y: 0, width: 400, height: 300 });
  board.nodes.create({
    id: "note",
    type: "text",
    parentId: "f1",
    x: 10,
    y: 40,
    width: 120,
    height: 80,
    props: { text: "hello" },
  });
  board.nodes.create({
    id: "stepA",
    type: "processing",
    parentId: "f1",
    x: 160,
    y: 40,
    width: 160,
    height: 120,
    props: { status: "running" },
  });
  board.nodes.create({
    id: "freeIdle",
    type: "processing",
    x: 500,
    y: 40,
    width: 160,
    height: 120,
    props: { status: "idle" },
  });

  const activeStepRun: Run = {
    id: "run-1",
    canvasId: "c1",
    frameId: "f1",
    nodeId: "stepA",
    mode: "only",
    rerun: false,
    signature: "s",
    graph: "g",
    expires: 9999,
    created: 10,
    status: "running",
    steps: [
      {
        id: "note",
        frameId: "f1",
        type: "text",
        inputs: [],
        prompt: "",
        state: "input",
        key: "k0",
      },
      {
        id: "stepA",
        frameId: "f1",
        type: "processing",
        inputs: ["note"],
        prompt: "draw",
        state: "running",
        key: "k1",
      },
    ],
  };

  const { busyFrames, busyNodes } = computeBusySets([activeStepRun]);
  expect(busyFrames.has("f1")).toBe(true);
  expect(busyNodes.has("stepA")).toBe(true);
  expect(busyNodes.has("note")).toBe(true);
  expect(isNodeFlowBusy(board, "f1", busyFrames, busyNodes)).toBe(true);
  expect(isNodeFlowBusy(board, "stepA", busyFrames, busyNodes)).toBe(true);
  expect(isNodeFlowBusy(board, "freeIdle", busyFrames, busyNodes)).toBe(false);
  expect(matchScopeRun([activeStepRun], "f1", undefined)?.id).toBe("run-1");
  expect(matchScopeRun([activeStepRun], undefined, "stepA")?.id).toBe("run-1");
  expect(runProgress(activeStepRun)).toEqual({ completed: 0, total: 1, percent: 0 });

  const hostStub = {
    clientWidth: 800,
    clientHeight: 600,
    dataset: { canvasId: "c1" },
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as HTMLElement;
  const editorStub = { open: () => {}, close: () => {} } as unknown as TextEditorController;
  const commands = createCommands(board, editorStub, hostStub, () => {});
  commands.setBusyCheck((id) => isNodeFlowBusy(board, id, busyFrames, busyNodes));

  board.selection.set(["freeIdle", "f1"]);
  const engineStub = {
    board,
    host: hostStub,
    commands,
    editor: editorStub,
  } as unknown as ReadyBoard;
  const items = buildMenuItems(
    engineStub,
    { x: 10, y: 10, at: { x: 10, y: 10 }, nodeId: "freeIdle" },
    ((k: string) => k) as never,
    () => {},
    { frames: busyFrames, nodes: busyNodes },
  );
  expect(items.find((i) => i.label === "ctx.delete")?.disabled).toBe(true);
  expect(items.find((i) => i.label === "ctx.cut")?.disabled).toBe(true);

  commands.remove();
  expect(board.nodes.get("freeIdle")).toBeDefined();
  expect(board.nodes.get("f1")).toBeDefined();

  commands.setBusyCheck(() => false);
  board.selection.set(["freeIdle"]);
  commands.remove();
  expect(board.nodes.get("freeIdle")).toBeUndefined();
});
