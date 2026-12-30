import { expect, test } from "bun:test";
import { createApp } from "../../index.js";
import { callCanvasAgent } from "../canvases/agent.js";
import { PlaybookStore } from "../playbooks/store.js";
import { authorFlow } from "./author.js";
import { confirm, finish, fixture, scope } from "./fixture.js";
import { inspectFlows } from "./inspect.js";
import { Templates } from "./templates.js";

test("templates expose topology metadata, search, uses counter, and .skyflow.json export/import", async () => {
  const { workflows: w } = await fixture();
  const templates = new Templates(w.db);
  const app = createApp({ workflows: w, database: w.db });
  const saved = await templates.save({
    ...scope,
    name: "Origami Flow",
    description: "Paper crane",
  });
  expect([saved.slotCount, saved.stepCount, saved.uses]).toEqual([1, 3, 0]);
  expect(saved.steps.map((s) => s.id)).toEqual(["llm", "first", "last"]);

  const exportedRes = await app.request(`/sky-canvas/api/workflows/templates/${saved.id}`);
  expect(exportedRes.status).toBe(200);
  const exported = await exportedRes.json();
  expect(exported.template.version).toBe(1);
  expect(exported.template.nodes).toHaveLength(4);

  const importRes = await app.request("/sky-canvas/api/workflows/templates/import", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ record: { ...exported, name: "Imported Crane" } }),
  });
  expect(importRes.status).toBe(200);
  const imported = await importRes.json();
  expect(imported.id).not.toBe(saved.id);
  expect([imported.name, imported.slotCount, imported.stepCount]).toEqual(["Imported Crane", 1, 3]);

  await templates.expand({ id: imported.id, canvasId: "b" });
  const searched = await inspectFlows(w.db, { type: "flows", query: "crane" });
  expect(searched.items?.find((t) => t.id === imported.id)?.uses).toBe(1);

  const cyclic = structuredClone(exported);
  cyclic.template.connections.push({ source: "last", target: "llm", kind: "data" });
  const badCycle = await app.request("/sky-canvas/api/workflows/templates/import", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ record: cyclic }),
  });
  expect(badCycle.status).toBe(400);

  const badImg = structuredClone(exported);
  badImg.template.nodes.push({
    id: "img1",
    type: "image",
    x: 0,
    y: 0,
    width: 200,
    height: 200,
    props: {},
    assetRefs: { primary: { assetId: "missing_asset", variant: "original" } },
  });
  await expect(templates.import(badImg)).rejects.toThrow("missing_image");
  await expect(
    templates.import({
      graph: {
        nodes: [{ type: "frame" }, { id: "n1", type: "text", props: { text: "hi" } }],
        edges: [],
      },
    }),
  ).rejects.toThrow("invalid_template");

  const smallLong = structuredClone(exported);
  smallLong.template.nodes[0].width = 8;
  smallLong.template.nodes[0].name = "L".repeat(300);
  const reimported = await templates.import(smallLong);
  expect(reimported.slots[0].name).toHaveLength(300);
});

test("step playbookIds inject into LLM & generation prompts and invalidate cache on playbook edit", async () => {
  const { workflows: w, service, prompts, requests } = await fixture();
  const cfg = (await service.catalog.list())[0];
  const pbStore = new PlaybookStore(w.db);
  const emptyPb = await pbStore.edit({ op: "create", name: "Empty Guide", body: "   " });
  if (!("id" in emptyPb) || !emptyPb.id) throw Error("missing empty playbook id");
  const createdPb = await pbStore.edit({
    op: "create",
    name: "Studio Lighting",
    body: "Use warm rim light and soft diffused shadows.",
  });
  if (!("id" in createdPb) || !createdPb.id) throw Error("missing playbook id");
  const pbId = createdPb.id;
  const sig = AbortSignal.timeout(5000);

  const emptyFlow = (await authorFlow(
    w.db,
    "b",
    {
      type: "flow",
      op: "create",
      name: "Empty PB",
      steps: [
        {
          ref: "g0",
          kind: "generate",
          connectionId: cfg.id,
          model: cfg.models[0],
          intent: "",
          playbookIds: [emptyPb.id],
        },
      ],
    },
    sig,
  )) as unknown as { frameId: string };
  await expect(w.preview({ canvasId: "b", frameId: emptyFlow.frameId })).rejects.toThrow();

  await expect(
    authorFlow(
      w.db,
      "b",
      {
        type: "flow",
        op: "create",
        name: "Bad",
        steps: [{ ref: "l", kind: "llm", prompt: "hi", playbookIds: ["pb_nonexistent"] }],
      },
      sig,
    ),
  ).rejects.toThrow("missing_playbook");

  const authored = (await authorFlow(
    w.db,
    "b",
    {
      type: "flow",
      op: "create",
      name: "PB Flow",
      steps: [
        { ref: "n", kind: "text", content: "ceramic mug" },
        { ref: "l", kind: "llm", prompt: "", playbookIds: [pbId], from: ["n"] },
        {
          ref: "g",
          kind: "generate",
          connectionId: cfg.id,
          model: cfg.models[0],
          intent: "",
          playbookIds: [pbId],
          from: ["l"],
        },
      ],
    },
    sig,
  )) as unknown as { frameId: string; refs: Record<string, string> };

  const mapRead = (await callCanvasAgent(w.db, "b", "canvas.read", { type: "map" }, sig)) as {
    data: {
      flows: Array<{ frameId: string; children: Array<{ id: string; playbookIds?: string[] }> }>;
    };
  };
  const flowMap = mapRead.data.flows.find((f) => f.frameId === authored.frameId);
  expect(flowMap?.children.find((c) => c.id === authored.refs.l)?.playbookIds).toEqual([pbId]);

  const plan1 = await w.preview({ canvasId: "b", frameId: authored.frameId });
  const run1 = await finish(w, (await w.confirm(confirm(plan1))).id);
  expect(run1.status).toBe("succeeded");
  expect(prompts.at(-1)).toContain("【秘籍：Studio Lighting】");
  expect(prompts.at(-1)).toContain("warm rim light");
  const genStep = run1.steps.find((s) => s.id === authored.refs.g);
  expect((await service.get(genStep?.jobId ?? ""))?.data.prompt).toContain("Studio Lighting");
  expect(requests).toHaveLength(1);

  const cachedPlan = await w.preview({ canvasId: "b", frameId: authored.frameId });
  expect(cachedPlan.steps.map((s) => s.state)).toEqual(["input", "cached", "cached"]);

  await pbStore.edit({
    op: "update",
    id: pbId,
    body: "Use high-contrast neon cyberpunk lighting.",
  });
  const invalidated = await w.preview({ canvasId: "b", frameId: authored.frameId });
  expect(invalidated.steps.map((s) => s.state)).toEqual(["input", "pending", "pending"]);

  await authorFlow(
    w.db,
    "b",
    {
      type: "flow",
      op: "edit",
      frameId: authored.frameId,
      updateSteps: [{ id: authored.refs.l, prompt: "plain", playbookIds: [] }],
    },
    sig,
  );
  const cleared = await w.preview({ canvasId: "b", frameId: authored.frameId });
  expect(cleared.steps.find((s) => s.id === authored.refs.l)?.playbookIds).toBeUndefined();
});
