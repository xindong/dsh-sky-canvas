import { expect, test } from "bun:test";
import type { Context } from "@deepseek-ai/cordis";
import {
  type ToolDefinition,
  type ToolRunContext,
  validateJsonSchemaValue,
} from "@deepseek-ai/dsh-tools";
import { loadDocument } from "../server/features/canvases/documents.js";
import { agentContext } from "../server/features/conversations/agent-context.js";
import { SelectionRegistry } from "../server/features/conversations/selection.js";
import { key, setup } from "../server/features/generation/fixture.js";
import { installGeneration } from "./generation.js";
import { installCanvasTools } from "./tools.js";

async function harness(compiler?: Parameters<typeof setup>[1]) {
  const fixture = await setup("OpenAI", compiler);
  const { service } = fixture;
  const tools = new Map<string, ToolDefinition>();
  const ctx = {
    tools: {
      register: (t: ToolDefinition) => {
        tools.set(t.name, t);
        return () => tools.delete(t.name);
      },
    },
  } as unknown as Context;
  const selections = new SelectionRegistry();
  const dispose = installGeneration(ctx, service);
  const remove = installCanvasTools(
    ctx,
    service.db,
    selections,
    ".build/test-exports",
    undefined,
    service,
  );
  const call = async (
    name: string,
    args: unknown,
    callId: string = crypto.randomUUID(),
    signal = AbortSignal.timeout(3500),
  ) => {
    const tool = tools.get(name)!;
    expect(validateJsonSchemaValue(tool.parameters, args)).toEqual([]);
    const result = await tool.execute(args, {
      signal,
      callId,
      agent: { session: { id: "active" } },
    } as unknown as ToolRunContext);
    return JSON.parse(JSON.stringify(result));
  };
  const doc = (id: string) => service.db.write((tx) => loadDocument(tx, id));
  return {
    ...fixture,
    selections,
    tools,
    doc,
    call,
    dispose: () => {
      dispose();
      remove();
    },
  };
}
test("chat submits once without a canvas, delivers to chat and reuses assets without generation", async () => {
  const { service, call, doc, requests, tools, dispose } = await harness();
  expect(tools.has("sky_generate")).toBe(false);
  const catalog = await call("inspect_aigc", {});
  expect(JSON.stringify(catalog)).not.toContain(key);
  expect(JSON.stringify(catalog)).not.toContain("gpt-image-1");
  expect(catalog.models).toHaveLength(2);
  const run = () => call("run_aigc", { intent: "cat" }, "same");
  const [a, b] = await Promise.all([run(), run()]);
  expect(a.generationId).toBe(b.generationId);
  expect(a.canvas_id).toBeUndefined();
  expect(a.next).toEqual({
    tool: "inspect_aigc",
    args: { generationIds: [a.generationId], waitSeconds: 30 },
  });
  const result = await call(a.next.tool, a.next.args);
  expect(result.done).toBe(true);
  const { media } = result.items[0];
  expect(media.kind).toBe("image");
  expect(requests.length).toBe(1);
  expect((await doc("a"))?.nodes).toHaveLength(0);
  expect((await doc("b"))?.nodes).toHaveLength(0);
  expect((await service.history())[0].assetId).toBe(media.assetId);
  expect(
    await call("draw_canvas", {
      canvas_id: "b",
      type: "create",
      nodes: [{ type: "image", source: media.source }],
    }),
  ).toMatchObject({ ok: true });
  expect((await doc("b"))?.nodes[0].assetRefs?.primary?.assetId).toBe(media.assetId);
  const edit = await call("run_aigc", { intent: "edit", inputs: [{ assetId: media.assetId }] });
  expect((await call("inspect_aigc", edit.next.args)).items[0].status).toBe("succeeded");
  expect(requests[1].url).toEndWith("/images/edits");
  expect((await call("inspect_aigc", { history: true })).history).toHaveLength(2);
  dispose();
  expect(tools.size).toBe(0);
});
test("workbench includes empty selection, tracks source and pins destination across navigation", async () => {
  const { selections, call, service, doc } = await harness();
  const context = () => agentContext(service.db, selections, "active");
  expect(await context()).toBeUndefined();
  const select = (canvasId: string, nodeIds: string[] = []) =>
    selections.set("page", { sessionId: "active", canvasId, nodeIds });
  select("a");
  expect(await context()).toContain("draw_canvas");
  const first = await call("draw_canvas", { type: "generate", intent: "first" });
  await call("inspect_aigc", first.next.args);
  select("a", [first.nodeId]);
  const second = await call("draw_canvas", { type: "generate", intent: "edit", canvas_id: "a" });
  select("b");
  expect((await call("inspect_aigc", second.next.args)).items[0].status).toBe("succeeded");
  expect((await doc("a"))?.metadata?.connections).toMatchObject([
    {
      source: first.nodeId,
      target: second.nodeId,
    },
  ]);
  expect((await doc("b"))?.nodes).toHaveLength(0);
  selections.delete("page");
  expect(await context()).toBeUndefined();
});
test("batch continuation only waits for unfinished jobs, abort leaves a job running, cancel wakes listeners", async () => {
  const gate = Promise.withResolvers<undefined>();
  let pause = false;
  const { call, requests, service } = await harness(async () => (pause ? gate.promise : undefined));
  const first = await call("run_aigc", { intent: "one" });
  await call("inspect_aigc", first.next.args);
  pause = true;
  const slow = await call("run_aigc", { intent: "two" });
  expect(slow.status).toBe("submitting");
  const batch = await call("inspect_aigc", {
    generationIds: [first.generationId, slow.generationId, slow.generationId],
    waitSeconds: 30,
  });
  expect(batch.items).toHaveLength(1);
  expect(batch.next.args.generationIds).toEqual([slow.generationId]);
  const pending = await call("inspect_aigc", { generationId: slow.generationId });
  expect(pending.done).toBe(false);
  const abort = new AbortController();
  const task = service.poll([slow.generationId], abort.signal, 30);
  abort.abort();
  await expect(task).rejects.toThrow();
  const watch = call("inspect_aigc", batch.next.args);
  const cancel = await call("cancel_aigc", { generationId: slow.generationId });
  expect(cancel.cancelled).toBe(true);
  gate.resolve(undefined);
  expect((await watch).items[0].status).toBe("cancelled");
  expect(requests.length).toBe(1);
});
