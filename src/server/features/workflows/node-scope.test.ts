import { expect, test } from "bun:test";
import type { Run } from "../../../shared/schemas/workflow.js";
import { confirm, finish, fixture, scope } from "./fixture.js";
import { save } from "./store.js";

test("runs a target and missing ancestors, then uses a saved output across upstream draft edits", async () => {
  const { workflows: w, edit, requests, prompts, service } = await fixture();
  const first = await w.preview({ canvasId: "a", nodeId: "first" });
  expect(first.steps.map((s) => s.id)).toEqual(["note", "llm", "first"]);
  const done = await finish(w, (await w.confirm(confirm(first))).id);
  expect(done.status).toBe("succeeded");
  expect(prompts).toEqual(["origami\n\ndescribe"]);
  expect(requests).toHaveLength(1);

  await edit((doc) => {
    doc.nodes[1].props = { text: "changed" };
    doc.nodes[2].props = { ...(doc.nodes[2].props as object), prompt: "changed too" };
    doc.nodes.push({ ...doc.nodes[4], id: "other" });
    const connections = doc.metadata?.connections;
    if (!Array.isArray(connections)) throw Error("fixture");
    connections.push({
      source: "first",
      target: "other",
      kind: "data",
    });
  });
  const last = await w.preview({ canvasId: "a", nodeId: "last" });
  const duplicate = await w.preview({ canvasId: "a", nodeId: "last" });
  const other = await w.preview({ canvasId: "a", nodeId: "other" });
  expect(last.steps.map((s) => [s.id, s.state])).toEqual([
    ["first", "cached"],
    ["last", "pending"],
  ]);
  expect(last.steps[0].asset).toBe(done.steps[2].asset);
  await Promise.all([
    w.confirm(confirm(last)),
    w.confirm(confirm(last)),
    w.confirm(confirm(other)),
  ]);
  const [left, right] = await Promise.all([finish(w, last.id), finish(w, other.id)]);
  expect(left.status).toBe("succeeded");
  expect(right.status).toBe("succeeded");
  await expect(w.confirm(confirm(duplicate))).rejects.toThrow("stale");
  expect(requests).toHaveLength(3);
  expect(prompts).toHaveLength(1);
  expect((await service.get(left.steps[1].jobId ?? ""))?.data.referenceIds).toEqual([
    done.steps[2].asset ?? "",
  ]);
  expect((await w.preview(scope)).steps.map((s) => s.state)).toEqual([
    "input",
    "pending",
    "pending",
    "pending",
    "pending",
  ]);
  expect(await w.history("a", true)).toEqual([]);
});

test("a free-canvas step uses root input links and leaves unrelated root nodes alone", async () => {
  const { workflows: w, edit, requests, prompts } = await fixture();
  await edit((doc) => {
    for (const node of doc.nodes) delete node.parentId;
    doc.metadata = {
      connections: [
        { source: "note", target: "llm" },
        { source: "llm", target: "first" },
      ],
    };
  });
  const plan = await w.preview({ canvasId: "a", nodeId: "first" });
  expect(plan.frameId).toBeUndefined();
  expect(plan.steps.map((s) => s.id)).toEqual(["note", "llm", "first"]);
  const run = await finish(w, (await w.confirm(confirm(plan))).id);
  expect(run.status).toBe("succeeded");
  expect(requests).toHaveLength(1);
  expect(prompts).toEqual(["origami\n\ndescribe"]);
  expect((await w.preview({ canvasId: "a", nodeId: "first" })).steps.map((s) => s.state)).toEqual([
    "cached",
    "pending",
  ]);
});

test("recovery keeps an uncertain single-step submission from being repeated by either scope", async () => {
  const { workflows: w, edit, requests } = await fixture();
  await edit((doc) => {
    doc.metadata = { connections: [] };
  });
  const input = { canvasId: "a", nodeId: "first" };
  const run: Run = { ...(await w.preview(input)), status: "running", created: 1 };
  run.steps[0].state = "running";
  run.steps[0].jobId = crypto.randomUUID();
  await w.db.write((tx) => save(tx, run));
  await w.recover();
  expect((await finish(w, run.id)).status).toBe("unknown");
  await expect(w.preview(input)).rejects.toThrow("unknown");
  await expect(w.preview(scope)).rejects.toThrow("unknown");
  expect(requests).toHaveLength(0);
});
