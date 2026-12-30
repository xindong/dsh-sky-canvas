import { expect, test } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import type { Run } from "../../../shared/schemas/workflow.js";
import { callCanvasAgent } from "../canvases/agent.js";
import { authorFlow } from "./author.js";
import { hash } from "./compile.js";
import { confirm, finish, fixture, scope } from "./fixture.js";
import { save } from "./store.js";

test("active runs lock cached upstream dependencies until completion or cancellation", async () => {
  const { workflows: w, edit, language, requests } = await fixture();
  await edit((d) => {
    d.nodes.push({
      ...d.nodes[2],
      id: "slow",
      props: { prompt: "wait", outputFormat: "text", status: "idle" },
    });
    const edges = (d.metadata?.connections ?? []) as Array<Record<string, unknown>>;
    edges.push({ id: "edge-slow", source: "slow", target: "last", kind: "data" });
  });
  expect((await finish(w, (await w.confirm(confirm(await w.preview(scope)))).id)).status).toBe(
    "succeeded",
  );
  const initialCalls = requests.length;
  let gate = Promise.withResolvers<void>();
  let entered = Promise.withResolvers<void>();
  language.complete = async (_m, p, signal) => {
    if (p.includes("wait")) {
      entered.resolve();
      await Promise.race([
        gate.promise,
        new Promise((_, rej) => signal.addEventListener("abort", () => rej(Error("abort")))),
      ]);
    }
    return "slow text";
  };
  const downPlan = await w.preview({ canvasId: "a", nodeId: "slow", mode: "downstream" });
  expect(downPlan.steps.find((s) => s.id === "first")?.state).toBe("cached");
  const activeRun = await w.confirm(confirm(downPlan));
  await entered.promise;
  await expect(w.preview({ canvasId: "a", nodeId: "first" })).rejects.toThrow("running");
  gate.resolve();
  expect((await finish(w, activeRun.id)).status).toBe("succeeded");
  expect(requests.length).toBe(initialCalls + 1);
  const runNode = async (nodeId: string) =>
    finish(w, (await w.confirm(confirm(await w.preview({ canvasId: "a", nodeId })))).id);
  expect((await runNode("first")).status).toBe("succeeded");

  gate = Promise.withResolvers<void>();
  entered = Promise.withResolvers<void>();
  const cancelRun = await w.confirm(
    confirm(await w.preview({ canvasId: "a", nodeId: "slow", mode: "downstream" })),
  );
  await entered.promise;
  await expect(w.preview({ canvasId: "a", nodeId: "first" })).rejects.toThrow("running");
  expect((await w.cancel(cancelRun.id)).status).toBe("cancelled");
  expect((await runNode("first")).status).toBe("succeeded");
});

test("same-parameter upstream rerun invalidates downstream cache iff output or asset changed", async () => {
  const { workflows: w, language } = await fixture();
  let answer = "paper bird";
  language.complete = async () => answer;
  const runScope = async (s: Parameters<typeof w.preview>[0]) =>
    finish(w, (await w.confirm(confirm(await w.preview(s)))).id);
  expect((await runScope(scope)).status).toBe("succeeded");

  await runScope({ canvasId: "a", nodeId: "llm" });
  expect((await w.preview(scope)).steps.map((s) => s.state)).toEqual([
    "input",
    "cached",
    "cached",
    "cached",
  ]);

  answer = "golden crane";
  await runScope({ canvasId: "a", nodeId: "llm" });
  const textChanged = await w.preview(scope);
  expect(textChanged.steps.map((s) => s.state)).toEqual(["input", "cached", "pending", "pending"]);
  await finish(w, (await w.confirm(confirm(textChanged))).id);

  await runScope({ canvasId: "a", nodeId: "first" });
  expect((await w.preview(scope)).steps.map((s) => s.state)).toEqual([
    "input",
    "cached",
    "cached",
    "pending",
  ]);
});

test("multi-frame selection locks all involved frames against flow edit and canvas delete/update", async () => {
  const { workflows: w, service, language } = await fixture();
  const cfg = (await service.catalog.list())[0];
  const sig = AbortSignal.timeout(5000);
  const createFrame = async (body: object) => {
    const res = await authorFlow(w.db, "b", { type: "flow", op: "create", ...body }, sig);
    return res as unknown as { frameId: string; refs: Record<string, string> };
  };
  const f1 = await createFrame({ name: "F1", steps: [{ ref: "l1", kind: "llm", prompt: "one" }] });
  const f2 = await createFrame({
    name: "F2",
    steps: [
      { ref: "n2", kind: "text", text: "seed" },
      {
        ref: "g2",
        kind: "generate",
        connectionId: cfg.id,
        model: cfg.models[0],
        intent: "two",
        from: ["n2"],
      },
    ],
  });
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  language.complete = async () => {
    entered.resolve();
    await gate.promise;
    return "done";
  };
  const run = await w.confirm(
    confirm(await w.preview({ canvasId: "b", nodeIds: [f1.refs.l1, f2.refs.g2] })),
  );
  await entered.promise;
  for (const frameId of [f1.frameId, f2.frameId]) {
    await expect(
      authorFlow(w.db, "b", { type: "flow", op: "edit", frameId, name: "Blocked" }, sig),
    ).rejects.toThrow("running");
    await expect(
      callCanvasAgent(w.db, "b", "canvas.write", { type: "delete", nodeIds: [frameId] }, sig),
    ).rejects.toThrow("running");
  }
  await expect(
    callCanvasAgent(
      w.db,
      "b",
      "canvas.write",
      { type: "update", updates: [{ id: f2.refs.n2, content: "mutated" }] },
      sig,
    ),
  ).rejects.toThrow("running");
  gate.resolve();
  expect((await finish(w, run.id)).status).toBe("succeeded");
  await authorFlow(
    w.db,
    "b",
    { type: "flow", op: "edit", frameId: f2.frameId, name: "Released" },
    sig,
  );
});

test("pre-upgrade saved runs without step.frameId recover unchanged canvases, reject edits, and never resubmit", async () => {
  const { workflows: w, requests, edit } = await fixture();
  const plan = await w.preview(scope);
  const legacySteps = plan.steps.map(({ frameId: _f, ...rest }) => ({ ...rest }));
  const legacyGraph = hash(legacySteps.map((s) => s.key));
  expect(plan.graph).toBe(legacyGraph);
  const firstOnly = await finish(
    w,
    (await w.confirm(confirm(await w.preview({ canvasId: "a", nodeId: "first" })))).id,
  );
  expect(requests).toHaveLength(1);
  const doneFirst = firstOnly.steps.find((s) => s.id === "first");
  if (!doneFirst) throw Error("missing first step");
  const legacyRun: Run = {
    ...plan,
    id: crypto.randomUUID(),
    created: 2,
    status: "running",
    graph: legacyGraph,
    steps: legacySteps.map((s) =>
      s.id === "llm"
        ? { ...s, state: "succeeded", output: "paper bird" }
        : s.id === "first"
          ? { ...s, state: "succeeded", jobId: doneFirst.jobId, asset: doneFirst.asset }
          : s,
    ),
  };
  await w.db.write((tx) => save(tx, legacyRun));
  await w.recover();
  expect((await finish(w, legacyRun.id)).status).toBe("succeeded");
  expect(requests).toHaveLength(2);

  await w.db.write((tx) => save(tx, { ...legacyRun, id: "stale-legacy", status: "running" }));
  await edit((d) => {
    d.nodes[1].props = { text: "tampered while offline" };
  });
  await w.recover();
  await delay(80);
  const halted = await w.get("stale-legacy");
  expect([halted?.status, halted?.steps.find((s) => s.id === "last")?.state]).toEqual([
    "failed",
    "blocked",
  ]);
  expect(requests).toHaveLength(2);
});
