import { expect, test } from "bun:test";
import type { Context } from "@deepseek-ai/cordis";
import {
  type PreToolDecision,
  type ToolDefinition,
  type ToolRunContext,
  validateJsonSchemaValue,
} from "@deepseek-ai/dsh-tools";
import { loadDocument } from "../server/features/canvases/documents.js";
import { SelectionRegistry } from "../server/features/conversations/selection.js";
import { key } from "../server/features/generation/fixture.js";
import { finish, fixture } from "../server/features/workflows/fixture.js";
import { installFlowTool } from "./run-flow.js";
import { installCanvasTools } from "./tools.js";

async function harness() {
  const f = await fixture();
  const { workflows: w, service } = f;
  const selections = new SelectionRegistry();
  selections.set("test", { sessionId: "s", canvasId: "b", nodeIds: [] });
  const tools = new Map<string, ToolDefinition>();
  type Gate = (e: unknown, next: () => Promise<PreToolDecision>) => Promise<PreToolDecision>;
  let gate: Gate | undefined;
  const ctx = {
    tools: {
      register(t: ToolDefinition) {
        tools.set(t.name, t);
        return () => tools.delete(t.name);
      },
    },
    on(event: string, g: Gate) {
      expect(event).toBe("tools/pre-execute");
      gate = g;
      return () => {
        gate = undefined;
      };
    },
  } as unknown as Context;
  const remove = installCanvasTools(ctx, w.db, selections, "unused", undefined, service);
  const dispose = installFlowTool(ctx, w, selections);
  const call = async (name: string, args: unknown, session = "s") => {
    const t = tools.get(name)!;
    expect(validateJsonSchemaValue(t.parameters, args)).toEqual([]);
    const result = await t.execute(args, {
      signal: AbortSignal.timeout(5000),
      agent: { session: { id: session } },
    } as unknown as ToolRunContext);
    const value = JSON.stringify(result);
    expect(value).not.toContain(key);
    expect(value).not.toContain('"connection":');
    return JSON.parse(value);
  };
  const config = (await service.catalog.list())[0];
  const generate = { kind: "generate", model: config.models[0], connectionId: config.id };
  const steps = [
    { ref: "n", kind: "text", text: "paper" },
    { ref: "l", kind: "llm", prompt: "bird", from: ["n"] },
    { ...generate, ref: "g", from: ["l"] },
    { ...generate, ref: "z", intent: "next", from: ["g"] },
  ];
  const draw = (input: object) => call("draw_canvas", { type: "flow", ...input });
  const inspect = (input: object) => call("inspect_canvas", input);
  const create = async () => (await draw({ op: "create", name: "Sky", steps })).data;
  return {
    ...f,
    w,
    tools,
    call,
    draw,
    inspect,
    create,
    steps,
    policy: (args: unknown, prior: PreToolDecision = { kind: "allow" }) =>
      gate?.({ name: "run_flow", arguments: args }, async () => prior),
    dispose: () => {
      remove();
      dispose();
      expect(gate).toBeUndefined();
      expect(tools.size).toBe(0);
    },
  };
}

test("tools author the frame, inspect links, save and deploy templates with no paid calls", async () => {
  const { create, draw, inspect, requests, dispose } = await harness();
  const { frameId, refs } = await create();
  const map = await inspect({ type: "map" });
  expect(map.data.flows[0].frameId).toBe(frameId);
  const nodes = await inspect({ type: "nodes", ids: [frameId, refs.l] });
  expect(nodes.data.nodes.find((n: { id: string }) => n.id === frameId).children).toContain(refs.l);
  expect(nodes.data.nodes.find((n: { id: string }) => n.id === refs.l).parentId).toBe(frameId);
  expect(nodes.data.connections[0].kind).toBe("data");
  expect((await inspect({ type: "nodes", types: ["llm"] })).data.nodes).toHaveLength(1);
  await draw({
    op: "edit",
    frameId,
    updateSteps: [{ id: refs.l, prompt: "nest" }],
    removeNodeIds: [refs.z],
    addSteps: [{ ref: "x", kind: "text", text: "forest" }],
    addConnections: [{ from: "x", to: refs.l }],
    relayout: true,
  });
  const { id } = (await draw({ op: "save", frameId })).data;
  expect((await inspect({ type: "flows", query: "Sky" })).data.items[0].id).toBe(id);
  expect(JSON.stringify((await inspect({ type: "flows", id })).data.item)).toContain("nest");
  const deployed = await draw({ op: "deploy", flowId: id, x: 88, y: 300 });
  expect(deployed.data.frameId).not.toBe(frameId);
  expect(deployed.data.nodeIds).toHaveLength(4);
  expect(requests).toHaveLength(0);
  dispose();
});
test("graph edits reject cycles, external members and duplicate references atomically", async () => {
  const { w, create, draw, steps } = await harness();
  const { frameId, refs } = await create();
  const doc = () => w.db.write((tx) => loadDocument(tx, "b"));
  const initial = await doc();

  await expect(
    draw({
      op: "edit",
      frameId,
      removeNodeIds: [refs.n],
      addConnections: [{ from: refs.z, to: refs.g }],
    }),
  ).rejects.toThrow("cycle");
  await expect(
    draw({ op: "edit", frameId, updateSteps: [{ id: frameId, text: "foreign" }] }),
  ).rejects.toThrow("member");
  await expect(draw({ op: "create", name: "dup", steps: [steps[0], steps[0]] })).rejects.toThrow(
    "duplicate_ref",
  );
  await expect(w.preview({ canvasId: "a", frameId })).rejects.toThrow("frame");
  expect(await doc()).toEqual(initial);
});
test("preview and approval bind the session and canvas, replay only follows the original job", async () => {
  const { call, policy, create, requests, prompts, w, draw } = await harness();
  const { frameId, refs } = await create();
  const run = (a: object) => call("run_flow", a);
  const preview = { action: "preview", frame_id: frameId };
  expect((await policy(preview))?.kind).toBe("allow");
  const issue = async () => {
    const p = await run(preview);
    expect(p.potentially_billable).toBe(3);
    return {
      action: "confirm",
      confirm: true,
      confirmation_id: p.confirmation_id,
      signature: p.signature,
    };
  };
  const ticket = await issue();
  expect((await policy(ticket))?.kind).toBe("ask");
  expect((await policy(ticket, { kind: "deny", reason: "host" }))?.kind).toBe("deny");
  await expect(run({ ...ticket, confirm: false })).rejects.toThrow();
  await expect(run({ ...ticket, canvas_id: "a" })).rejects.toThrow("scope");
  await expect(call("run_flow", { ...ticket, canvas_id: "b" }, "other")).rejects.toThrow("scope");
  await expect(
    w.confirm({ id: ticket.confirmation_id, signature: ticket.signature, confirm: true }),
  ).rejects.toThrow("scope");
  await draw({ op: "edit", frameId, updateSteps: [{ id: refs.n, text: "origami" }] });
  await expect(run(ticket)).rejects.toThrow("stale");
  expect(requests).toHaveLength(0);
  const current = await issue();
  const [a, b] = await Promise.all([run(current), run(current)]);
  expect(a.run_id).toBe(b.run_id);
  expect((await finish(w, a.run_id)).status).toBe("succeeded");
  expect((await run(a.next.args)).status).toBe("succeeded");
  expect((await run({ action: "status" })).runs[0].run_id).toBe(a.run_id);
  expect((await run(current)).status).toBe("succeeded");
  expect(prompts).toEqual(["origami\n\nbird"]);
  expect(requests).toHaveLength(2);
});
test("cancellation targets one canvas and stops pending work", async () => {
  const { call, create, language, requests } = await harness();
  const { frameId } = await create();
  const entered = Promise.withResolvers<void>();
  language.complete = async (_model, _prompt, signal) => {
    entered.resolve();
    return new Promise<string>((_, reject) =>
      signal.addEventListener("abort", () => reject(Error("stopped")), { once: true }),
    );
  };
  const p = await call("run_flow", { action: "preview", frame_id: frameId });
  const { run_id } = await call("run_flow", {
    action: "confirm",
    confirm: true,
    confirmation_id: p.confirmation_id,
    signature: p.signature,
  });
  await entered.promise;
  await expect(call("run_flow", { action: "cancel", canvas_id: "a", run_id })).rejects.toThrow(
    "run_not_found",
  );
  expect((await call("run_flow", { action: "cancel", run_id })).status).toBe("cancelled");
  expect(requests).toHaveLength(0);
});
