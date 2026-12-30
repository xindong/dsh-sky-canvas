import { expect, test } from "bun:test";
import type { BoardDocument } from "pixiboardjs/core";
import { mergeDocuments } from "./rebase.ts";

const doc = (...nodes: object[]) => ({ schemaVersion: 1, revision: 0, nodes, assets: [] });
const node = { id: "PRC_1", type: "processing", x: 0, y: 0, props: { status: "submitting" } };
const merge = (base: object, local: object, remote: object) =>
  mergeDocuments(base as BoardDocument, local as BoardDocument, remote as BoardDocument)?.nodes;

test("moving a generating node merges with status updates and completion", () => {
  const done = { ...node, type: "image", props: {} };
  expect(merge(doc(node), doc({ ...node, x: 50 }), doc(done))).toEqual([
    { ...done, x: 50 },
  ] as never);
});

test("deleting a generating node wins over its status updates", () => {
  expect(merge(doc(node), doc(), doc({ ...node, props: { status: "running" } }))).toEqual([]);
});

test("frame moves and draft edits survive a concurrent result", () => {
  for (const type of ["processing", "llm"]) {
    const old = {
      ...node,
      type,
      parentId: "f",
      props: { draft: "a", prompt: "a", status: "running" },
    };
    const local = { ...old, x: 55, props: { ...old.props, draft: "b", prompt: "b" } };
    const remote = {
      ...old,
      props: { ...old.props, status: "succeeded", output: "answer" },
      assetRefs: { primary: { assetId: "result" } },
    };
    expect(merge(doc(old), doc(local), doc(remote))).toMatchObject([
      {
        x: 55,
        parentId: "f",
        props: { status: "succeeded", draft: "b", prompt: "b", output: "answer" },
        assetRefs: remote.assetRefs,
      },
    ]);
  }
});
