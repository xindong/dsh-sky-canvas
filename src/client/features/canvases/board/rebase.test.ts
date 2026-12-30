import { afterEach, expect, test } from "bun:test";
import { callCanvasAgent } from "../../../../server/features/canvases/agent.ts";
import { mergeDocuments } from "./rebase.ts";
import { syncFixture } from "./sync.fixture.ts";

const node = (id: string, text = id) =>
  ({ id, type: "text", x: 0, y: 0, width: 200, height: 160, props: { text } }) as never;
const doc = (...nodes: unknown[]) =>
  ({ schemaVersion: 1, revision: 0, nodes, assets: [] }) as never;

test("merge: each side's edits to different nodes survive; same-node edits conflict", () => {
  const base = doc(node("a"), node("b"));
  expect(
    mergeDocuments(base, doc(node("a", "mine"), node("b"), node("c")), doc(node("a"), node("d")))
      ?.nodes.map((n: { id: string }) => n.id)
      .sort(),
  ).toEqual(["a", "c", "d"]);
  const merged = mergeDocuments(
    base,
    doc(node("a", "mine"), node("b")),
    doc(node("a"), node("b", "theirs")),
  );
  expect(JSON.stringify(merged?.nodes)).toContain("mine");
  expect(JSON.stringify(merged?.nodes)).toContain("theirs");
  expect(mergeDocuments(base, doc(node("a", "mine")), doc(node("a", "theirs")))).toBeUndefined();
  expect(mergeDocuments(base, doc(node("a")), doc(node("a", "gone-by-edit")))).toBeDefined();
  expect(mergeDocuments(base, doc(node("b")), doc(node("a", "edited"), node("b")))).toBeUndefined();
});

const fixture = syncFixture();
afterEach(fixture.teardown);

test("an Agent import landing while the page has unsaved edits merges instead of conflicting", async () => {
  const errors: string[] = [];
  const { board, sync, database } = await fixture.setup(errors);
  await board.nodes.create(node("local-1") as never);
  await sync.flush(); // saved: base revision known
  // The page edits (dirty, not yet saved) ...
  board.transaction(
    "Edit",
    () => board.nodes.update("local-1", { props: { text: "mine" } } as never),
    {
      origin: "ui",
    },
  );
  // ... while an import commits on the server: the page's base revision is now stale.
  const written = await callCanvasAgent(database, "board", "canvas.write", {
    type: "create",
    nodes: [{ type: "text", content: "from import" }],
  });
  expect(written.ok).toBe(true);
  await sync.flush();
  expect(() => sync.assertSaved()).not.toThrow();
  expect(errors.filter(Boolean)).toEqual([]);
  const texts = board.document
    .toJSON()
    .nodes.map((n) => JSON.stringify((n as { props: unknown }).props));
  expect(texts.some((t) => t.includes("mine"))).toBe(true);
  expect(texts.some((t) => t.includes("from import"))).toBe(true);
  const saved = await (await fetch("/sky-canvas/api/canvases/board/document")).json();
  expect(JSON.stringify(saved.document.nodes)).toContain("mine");
  expect(JSON.stringify(saved.document.nodes)).toContain("from import");
});

test("rebasing a remote asset update reloads cleanly without leaving board dirty", async () => {
  const errors: string[] = [];
  const { board, sync } = await fixture.setup(errors);
  await board.nodes.create(node("local-1") as never);
  await sync.flush();
  const current = (await (await fetch("/sky-canvas/api/canvases/board/document")).json()).document;
  const remotePut = await fetch("/sky-canvas/api/canvases/board/document", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      baseRevision: current.revision,
      document: {
        ...current,
        assets: [{ id: "asset-1", kind: "image", mime: "image/png" }],
      },
    }),
  });
  expect(remotePut.ok).toBe(true);
  board.transaction(
    "Edit",
    () => board.nodes.update("local-1", { props: { text: "edited-after-asset" } } as never),
    { origin: "ui" },
  );
  await sync.flush();
  expect(() => sync.assertSaved()).not.toThrow();
  expect(errors.filter(Boolean)).toEqual([]);
});
