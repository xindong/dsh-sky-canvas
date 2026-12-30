import { expect, test } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import { type BoardDocument, createBoardCore } from "pixiboardjs/core";
import { createNodeTypeRegistry } from "../../../shared/board/node-types.js";
import type { Plan, Run } from "../../../shared/schemas/workflow.js";
import { createApp } from "../../index.js";
import { loadDocument, persistDocument } from "../canvases/documents.js";
import { cleanup, setup } from "../generation/fixture.js";
import { Workflows } from "./service.js";
import { save } from "./store.js";

const scope = { canvasId: "a", frameId: "flow" };
const confirm = ({ id, signature }: Plan) => ({ id, signature, confirm: true });
async function finish(s: Workflows, id: string) {
  for (let i = 0; i < 300; i++) {
    const run = await s.get(id);
    if (run && run.status !== "running") return run;
    await delay(15);
  }
  throw Error("timeout");
}
async function fixture() {
  const { service, config, requests } = await setup();
  const { db } = service;
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry() });
  const target = config.id + "/" + config.models[0];
  for (const [id, type] of [
    ["flow", "frame"],
    ["note", "text"],
    ["llm", "llm"],
    ["first", "processing"],
    ["last", "processing"],
  ]) {
    core.nodes.create({
      id,
      type,
      x: 10,
      y: 20,
      width: 220,
      height: 140,
      parentId: id === "flow" ? undefined : "flow",
      props:
        type === "text"
          ? { text: "origami" }
          : type === "llm"
            ? { prompt: "describe" }
            : { status: "idle", draft: { target, intent: id } },
    });
  }
  for (const [source, target] of [
    ["note", "llm"],
    ["llm", "first"],
    ["first", "last"],
  ])
    core.connections.create({ source, target, kind: "data" });
  const edit = (fn: (doc: BoardDocument) => void) =>
    db.write(async (tx) => {
      const d = await loadDocument(tx, "a");
      if (!d) throw Error("fixture");
      fn(d);
      d.revision++;
      await persistDocument(tx, "a", d);
    });
  await edit((d) => Object.assign(d, core.document.toJSON()));
  const prompts: string[] = [];
  const language = {
    current: () => ({ provider: "fake", model: "offline" }),
    complete: async (_model: unknown, prompt: string, _signal: AbortSignal) => {
      prompts.push(prompt);
      return "paper bird";
    },
  };
  let now = 100;
  const workflows = new Workflows(service, language, () => now++);
  cleanup.unshift(() => workflows.dispose());
  return {
    workflows,
    requests,
    prompts,
    language,
    service,
    edit,
    expire: () => {
      now += 310000;
    },
  };
}

test("one confirmation runs text → LLM → media → pinned edit once, then reuses prior results", async () => {
  const { workflows: w, requests, prompts, service } = await fixture();
  const plan = await w.preview(scope);
  expect(plan.steps.map((s) => s.id)).toEqual(["note", "llm", "first", "last"]);
  expect(requests).toHaveLength(0);
  await expect(w.confirm({ ...confirm(plan), confirm: false })).rejects.toThrow();
  await Promise.all([w.confirm(confirm(plan)), w.confirm(confirm(plan))]);
  const run = await finish(w, plan.id);
  expect(run.status).toBe("succeeded");
  expect(prompts).toEqual(["origami\n\ndescribe"]);
  const first = run.steps[2],
    last = run.steps[3];
  expect((await service.get(first.jobId ?? ""))?.data.prompt).toBe("paper bird\n\nfirst");
  expect((await service.get(last.jobId ?? ""))?.data.referenceIds).toEqual([first.asset ?? ""]);
  expect((await w.preview(scope)).steps.map((s) => s.state)).toEqual([
    "input",
    "cached",
    "cached",
    "cached",
  ]);
  expect((await w.preview({ ...scope, rerun: true })).steps[1].state).toBe("pending");
  expect(requests).toHaveLength(2);
  run.status = "running";
  last.state = "running";
  delete last.asset;
  await w.db.write((tx) => save(tx, run));
  await w.recover();
  expect((await finish(w, run.id)).steps[3].asset).toBeTruthy();
  expect(requests).toHaveLength(2);
});
test("rejects stale, expired and cyclic plans without provider calls", async () => {
  const { workflows: w, requests, edit, expire } = await fixture();
  const plan = await w.preview(scope);
  await edit((d) => {
    d.nodes[1].props = { text: "different" };
  });
  await expect(w.confirm(confirm(plan))).rejects.toThrow("stale");
  const changed = await w.preview(scope);
  expire();
  await expect(w.confirm(confirm(changed))).rejects.toThrow("expired");
  await edit((d) => {
    d.metadata = {
      connections: [
        { source: "llm", target: "first", kind: "data" },
        { source: "first", target: "llm", kind: "data" },
      ],
    };
  });
  await expect(w.preview(scope)).rejects.toThrow("cycle");
  expect(requests).toHaveLength(0);
});
test("independent branches complete after a failed step", async () => {
  const { workflows: w, edit } = await fixture();
  await edit((d) => {
    d.nodes.push({ ...d.nodes[3], id: "isolated" });
    d.nodes[3].props = {
      ...(d.nodes[3].props as object),
      draft: { ...(d.nodes[3].props as { draft: object }).draft, intent: "x".repeat(7999) },
    };
  });
  const plan = await w.preview(scope);
  const run = await finish(w, (await w.confirm(confirm(plan))).id);
  expect(run.steps.map((s) => s.state)).toEqual([
    "input",
    "succeeded",
    "failed",
    "blocked",
    "succeeded",
  ]);
  expect(run.status).toBe("failed");
});
test("cancellation prevents downstream submissions, including on restart", async () => {
  const { workflows: w, language, requests } = await fixture();
  const entered = Promise.withResolvers<void>();
  language.complete = async (_m, _p, signal) => {
    entered.resolve();
    await delay(5000, undefined, { signal });
    return "late";
  };
  const run = await w.confirm(confirm(await w.preview(scope)));
  await entered.promise;
  expect((await w.cancel(run.id)).status).toBe("cancelled");
  await w.recover();
  expect((await w.get(run.id))?.steps[2].state).toBe("cancelled");
  expect(requests).toHaveLength(0);
});
test("missing job after interruption becomes unknown and cannot be resubmitted", async () => {
  const { workflows: w, requests } = await fixture();
  const plan = await w.preview(scope);
  const run: Run = { ...plan, created: 1, status: "running" };
  run.steps[1].state = "succeeded";
  run.steps[2].state = "running";
  run.steps[2].jobId = crypto.randomUUID();
  await w.db.write((tx) => save(tx, run));
  await w.recover();
  expect((await finish(w, run.id)).status).toBe("unknown");
  await expect(w.preview({ ...scope, rerun: true })).rejects.toThrow("unknown");
  expect(requests).toHaveLength(0);
});
test("authenticated app surface requires JSON and explicit confirmation", async () => {
  const { workflows, requests } = await fixture();
  const app = createApp({ workflows, database: workflows.db });
  const api = (path: string, body: object) =>
    app.request("/sky-canvas/api/workflows/" + path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    });
  const plan = (await (await api("preview", scope)).json()) as Plan;
  expect((await api("confirm", { id: plan.id, signature: plan.signature })).status).toBe(400);
  expect(requests).toHaveLength(0);
});
