import { expect, test } from "bun:test";
import type { Context } from "@deepseek-ai/cordis";
import {
  type ToolDefinition,
  type ToolRunContext,
  validateJsonSchemaValue,
} from "@deepseek-ai/dsh-tools";
import { SelectionRegistry } from "../server/features/conversations/selection.js";
import { finish, fixture } from "../server/features/workflows/fixture.js";
import { installFlowTool } from "./run-flow.js";
import { installCanvasTools } from "./tools.js";

test("run_flow supports node_id only/downstream, node_ids frame expansion, and rejects flow_id", async () => {
  const f = await fixture();
  const { workflows: w, service, requests } = f;
  const selections = new SelectionRegistry();
  selections.set("test", { sessionId: "s", canvasId: "b", nodeIds: [] });
  const tools = new Map<string, ToolDefinition>();
  const ctx = {
    tools: {
      register(t: ToolDefinition) {
        tools.set(t.name, t);
        return () => tools.delete(t.name);
      },
    },
    on() {
      return () => {};
    },
  } as unknown as Context;
  const offCanvas = installCanvasTools(ctx, w.db, selections, "unused", undefined, service);
  const offFlow = installFlowTool(ctx, w, selections);
  const call = async (name: string, args: unknown) => {
    const t = tools.get(name);
    if (!t) throw Error(`Missing tool ${name}`);
    expect(validateJsonSchemaValue(t.parameters, args)).toEqual([]);
    const result = await t.execute(args, {
      signal: AbortSignal.timeout(5000),
      agent: { session: { id: "s" } },
    } as unknown as ToolRunContext);
    return JSON.parse(JSON.stringify(result));
  };
  try {
    const config = (await service.catalog.list())[0];
    const generate = { kind: "generate", model: config.models[0], connectionId: config.id };
    const { frameId, refs } = (
      await call("draw_canvas", {
        type: "flow",
        op: "create",
        name: "Sky",
        steps: [
          { ref: "n", kind: "text", text: "paper" },
          { ref: "l", kind: "llm", prompt: "bird", from: ["n"] },
          { ...generate, ref: "g", from: ["l"] },
          { ...generate, ref: "z", intent: "next", from: ["g"] },
        ],
      })
    ).data;
    await expect(call("run_flow", { action: "preview", flow_id: "tpl-1" })).rejects.toThrow(
      "deploy",
    );

    const single = await call("run_flow", { action: "preview", node_id: refs.g });
    expect([single.node_id, single.node_mode]).toEqual([refs.g, "only"]);
    expect(single.steps.map((s: { id: string }) => s.id)).toEqual([refs.n, refs.l, refs.g]);
    const started = await call("run_flow", {
      action: "confirm",
      confirm: true,
      confirmation_id: single.confirmation_id,
      signature: single.signature,
    });
    expect((await finish(w, started.run_id)).status).toBe("succeeded");
    expect((await call("run_flow", { action: "status", run_id: started.run_id })).status).toBe(
      "succeeded",
    );
    expect((await call("run_flow", { action: "status" })).runs[0]).toMatchObject({
      run_id: started.run_id,
      node_id: refs.g,
      node_mode: "only",
    });
    expect(requests).toHaveLength(1);

    const down = await call("run_flow", {
      action: "preview",
      node_id: refs.g,
      node_mode: "downstream",
    });
    expect(down.node_mode).toBe("downstream");
    expect(down.steps.map((s: { id: string; state: string }) => [s.id, s.state])).toEqual([
      [refs.l, "cached"],
      [refs.g, "pending"],
      [refs.z, "pending"],
    ]);

    const multi = await call("run_flow", { action: "preview", node_ids: [frameId] });
    expect(multi.node_ids).toEqual([frameId]);
    expect(multi.potentially_billable).toBe(1);
    const multiRerun = await call("run_flow", {
      action: "preview",
      node_ids: [frameId],
      rerun: true,
    });
    expect(multiRerun.potentially_billable).toBe(3);
  } finally {
    offCanvas();
    offFlow();
  }
});
