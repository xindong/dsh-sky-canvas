import { expect, test } from "bun:test";
import { createBoardCore } from "pixiboardjs/core";
import { frameLinks } from "../../../shared/board/flow-links.ts";
import { createBoardIdFactory } from "../../../shared/board/id.ts";
import { createNodeTypeRegistry } from "../../../shared/board/node-types.ts";
import { useAssetPanel } from "../assets/state.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { addStep, group } from "./author.ts";
import { copySelection, pasteSelection } from "./clipboard.ts";
import { placeInFrame } from "./placement.ts";

function engine() {
  const board = createBoardCore({
    nodeTypes: createNodeTypeRegistry(),
    idFactory: createBoardIdFactory(),
  });
  return {
    board,
    host: {},
    editor: { open: () => {} },
    commands: { focusNodes: (ids: string[]) => board.selection.set(ids) },
  } as unknown as ReadyBoard;
}
const point = { x: 80, y: 90 };
test("create and extend a frame, then duplicate its subgraph without stale job identity", () => {
  const e = engine(),
    b = e.board;
  group(e, [], point);
  const [frame] = b.selection.get();
  addStep(e, frame, "text");
  const [note] = b.selection.get();
  addStep(e, frame, "llm", note);
  const [writer] = b.selection.get();
  addStep(e, frame, "processing", writer);
  const [first] = b.selection.get();
  addStep(e, frame, "processing", first);
  expect(b.nodes.childrenOf(frame)).toHaveLength(4);
  expect(frameLinks(b.document.toJSON())).toHaveLength(3);
  b.nodes.update(first, {
    props: { status: "succeeded", generationId: "old", draft: { intent: "test" } },
  });
  b.selection.set([frame]);
  pasteSelection(b, copySelection(b), 24);
  const [next] = b.selection.get();
  expect(next).not.toBe(frame);
  const children = b.nodes.childrenOf(next);
  expect(children).toHaveLength(4);
  expect(children.every((n) => !JSON.stringify(n.props).includes("old"))).toBe(true);
  expect(frameLinks(b.document.toJSON())).toHaveLength(6);
  b.history.undo();
  expect(b.nodes.list()).toHaveLength(5);
});
test("group internal connections as data and refuse partial groups with external links", () => {
  const e = engine(),
    b = e.board;
  for (const [id, type] of [
    ["a", "text"],
    ["b", "processing"],
    ["c", "llm"],
  ])
    void b.nodes.create({ id, type, ...point, width: 120, height: 100, props: { status: "idle" } });
  b.connections.create({ source: "a", target: "b" });
  group(e, ["a", "c"], point);
  expect(b.nodes.list()).toHaveLength(3);
  group(e, ["a", "b"], point);
  expect(b.nodes.list()).toHaveLength(4);
  expect(frameLinks(b.document.toJSON())).toEqual([{ source: "a", target: "b", kind: "data" }]);
  expect(b.nodes.get("c")?.parentId).toBeUndefined();
});

test("an in-flight image keeps its frame after the picker closes", async () => {
  const e = engine();
  group(e, [], point);
  const [id] = e.board.selection.get();
  useAssetPanel.setState({ open: true, canvasId: "a", frameId: id });
  const target = useAssetPanel.getState().frameId;
  useAssetPanel.getState().setOpen(false);
  expect(useAssetPanel.getState().frameId).toBeUndefined();
  Object.assign(e.host, { isConnected: true });
  e.arrange = async () => {
    await e.board.nodes.create({
      id: "input",
      type: "image",
      ...point,
      width: 50,
      height: 50,
      props: {},
    });
  };
  await placeInFrame(e, ["input"], target);
  expect(e.board.nodes.get("input")?.parentId).toBe(id);
});
