import { expect, test } from "bun:test";
import { createBoardCore } from "pixiboardjs/core";
import { trackFrames } from "./frames.ts";
import { createNodeTypeRegistry } from "./node-types.ts";

test("trackFrames fits misaligned frames, follows child edits/deletes/undo, and ignores float drift", async () => {
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry() });
  const { nodes } = core;
  nodes.create({ id: "F", type: "frame", x: 0, y: 0, width: 1000, height: 1000 });
  nodes.create({ id: "a", type: "image", parentId: "F", x: 100, y: 800, width: 100, height: 80 });
  const frames = trackFrames(core, (changes) =>
    core.transaction(
      "fit",
      () => {
        for (const [id, box] of changes) nodes.update(id, box);
      },
      { origin: "frame-fit", recordHistory: false },
    ),
  );
  core.on("change", (e) => frames.changed(e.changeSet));
  frames.reset();
  const small = { x: 76, y: 712, width: 148, height: 192 };
  expect(nodes.get("F")).toMatchObject(small);
  nodes.resize("F", { handle: "se", deltaWorld: { x: 700, y: 600 } });
  expect(nodes.get("F")).toMatchObject(small);
  nodes.create({ id: "b", type: "image", parentId: "F", x: 400, y: 800, width: 100, height: 150 });
  await Promise.resolve();
  expect(nodes.get("F")).toMatchObject({ width: 448, height: 262 });
  nodes.update("b", { x: 200, height: 70 });
  await Promise.resolve();
  expect(nodes.get("F")).toMatchObject({ width: 248, height: 192 });
  nodes.remove("b");
  await Promise.resolve();
  expect(nodes.get("F")).toMatchObject(small);
  core.history.undo();
  await Promise.resolve();
  expect(nodes.get("F")).toMatchObject({ width: 248, height: 192 });

  let extraFits = 0;
  const tracked = trackFrames(core, () => {
    extraFits++;
  });
  core.on("change", (e) => tracked.changed(e.changeSet));
  tracked.reset();
  extraFits = 0;
  const dx = 3 / 0.7;
  const dy = 5 / 0.7;
  const fBefore = nodes.get("F");
  const aBefore = nodes.get("a");
  const bBefore = nodes.get("b");
  if (!fBefore || !aBefore || !bBefore) throw Error("missing nodes");
  core.transaction(
    "Move selection",
    () => {
      nodes.update("F", { x: fBefore.x + dx, y: fBefore.y + dy });
      nodes.update("a", { x: aBefore.x + dx, y: aBefore.y + dy });
      nodes.update("b", { x: bBefore.x + dx, y: bBefore.y + dy });
    },
    { origin: "ui" },
  );
  await Promise.resolve();
  expect(extraFits).toBe(0);
});
