import { expect, test } from "bun:test";
import type { Context } from "@deepseek-ai/cordis";
import type { ToolDefinition, ToolRunContext } from "@deepseek-ai/dsh-tools";
import { SelectionRegistry } from "../server/features/conversations/selection.js";
import { key, setup } from "../server/features/generation/fixture.js";
import { installGeneration } from "./generation.js";

test("DSH registered tool uses session selection and follows through delivery", async () => {
  const { service, input, requests } = await setup();
  const selections = new SelectionRegistry();
  selections.set("lease", { sessionId: "active", canvasId: "a", nodeIds: [] });
  selections.set("other", { sessionId: "other", canvasId: "b", nodeIds: [] });
  let tool!: ToolDefinition;
  const ctx = {
    tools: {
      register: (t: ToolDefinition) => {
        tool = t;
        return () => {};
      },
    },
  } as unknown as Context;
  const dispose = installGeneration(ctx, service, selections);
  const exec = {
    signal: AbortSignal.timeout(3000),
    agent: { session: { id: "active" } },
  } as ToolRunContext;
  expect(tool.name).toBe("sky_generate");
  const list = await tool.execute({ op: "catalog" }, exec);
  expect(JSON.stringify(list)).not.toContain(key);
  expect(JSON.stringify(list)).not.toContain("gpt-image-1");
  expect(JSON.stringify(list)).toContain("gpt-image-2.6-flare");
  expect(JSON.stringify(list)).toContain("gpt-image-2.6-sunburst");
  const { id, model, providerId, prompt } = input;
  const args = { op: "generate", id, model, providerId, prompt, params: { quality: "low" } };
  expect(await tool.execute(args, exec)).toMatchObject({ status: "succeeded", canvasId: "a" });
  expect(await tool.execute({ op: "inspect", id }, exec)).toMatchObject({ status: "succeeded" });
  expect(requests).toHaveLength(1);
  dispose();
});
