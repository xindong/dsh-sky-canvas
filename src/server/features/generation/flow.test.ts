import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { createBoardCore } from "pixiboardjs/core";
import { createNodeTypeRegistry } from "../../../shared/board/node-types.js";
import { documentSchema } from "../../../shared/schemas/document.schema.js";
import { generationSchema } from "../../../shared/schemas/generation.js";
import { exportArchive } from "../archives/archive-export.js";
import { importArchive } from "../archives/archive-import.js";
import { readAsset } from "../assets/storage.js";
import { loadDocument, persistDocument, validateDocument } from "../canvases/documents.js";
import { media } from "./drivers.js";
import { png, setup } from "./fixture.js";
import { readOutputs } from "./flow.js";

function graph() {
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry() });
  for (const [id, type] of [
    ["flow", "frame"],
    ["note", "text"],
    ["writer", "llm"],
    ["a", "processing"],
    ["b", "processing"],
  ]) {
    core.nodes.create({
      id,
      type,
      x: 20,
      y: 30,
      width: 200,
      height: 100,
      parentId: id === "flow" ? undefined : "flow",
      props: type === "processing" ? { status: "idle", draft: { prompt: "original" } } : {},
    });
  }
  for (const [source, target] of [
    ["note", "writer"],
    ["writer", "a"],
    ["a", "b"],
  ])
    core.connections.create({ source, target, kind: "data" });
  return core.document.toJSON();
}

test("old v1 documents and new frame graphs roundtrip, invalid boundaries fail closed", () => {
  const old = { schemaVersion: 1 as const, revision: 4, assets: [], nodes: [] };
  expect(validateDocument(old)).toMatchObject(old);
  const doc = graph();
  expect(validateDocument(documentSchema.parse(doc))).toEqual(doc);
  const last = doc.nodes.at(-1);
  if (!last) throw Error("fixture");
  last.parentId = "writer";
  expect(() => validateDocument(doc)).toThrow("invalid_parent");
  delete last.parentId;
  expect(() => validateDocument(doc)).toThrow("invalid_frame_link");
});

async function fixture() {
  const { service, input, wait, requests, respond } = await setup();
  await service.db.write(async (tx) => {
    await loadDocument(tx, "a");
    await persistDocument(tx, "a", graph());
  });
  const read = () => service.db.write((tx) => loadDocument(tx, "a"));
  const step = { frameId: "flow", runId: randomUUID(), assets: [] as string[] };
  return { service, input: { ...input, nodeId: "a" }, wait, requests, respond, step, read };
}
test("archive remaps both parents and edges", async () => {
  const { service } = await fixture();
  const zip = await exportArchive(service.db, "a");
  if (!zip) throw Error("export");
  const copy = await importArchive(service.db, zip.bytes, "example.zip");
  if (!copy.item) throw Error("import");
  const id = copy.item.id;
  const doc = await service.db.write((tx) => loadDocument(tx, id));
  const parent = doc?.nodes.find((n) => n.type === "frame");
  expect(parent?.id).toStartWith("FRM");
  expect(doc?.nodes.filter((n) => n.parentId === parent?.id)).toHaveLength(4);
  expect(doc?.metadata?.connections).toHaveLength(3);
});

test("flow jobs keep the draft, pin every result, and only accept a verified primary", async () => {
  const { service, input, wait, requests, respond, step, read } = await fixture();
  const before = await read();
  expect(generationSchema.safeParse({ ...input, flow: step }).success).toBeFalse();
  await expect(service.start(input)).rejects.toThrow("node");
  respond(() => Response.json({ data: [{ b64_json: png }, { b64_json: png }] }));
  await service.start(input, undefined, step);
  const job = await wait(input.id);
  expect(job?.status).toBe("succeeded");
  expect(job?.assetIds).toHaveLength(2);
  const doc = await read();
  const n = doc?.nodes.find((n) => n.id === "a");
  expect(doc?.revision).toBe((before?.revision ?? 0) + 2);
  expect(n).toMatchObject({
    parentId: "flow",
    type: "processing",
    props: { status: "succeeded", draft: { prompt: "original" }, outputCount: 2 },
  });
  expect(n?.assetRefs?.primary.assetId).toBe(job?.assetId);
  expect(n?.assetRefs?.["output:1"].assetId).toBe(job?.assetIds?.[1]);
  const next = { ...input, nodeId: "b", id: randomUUID(), sources: ["a"] };
  await expect(service.start(next, undefined, { ...step, assets: ["wrong"] })).rejects.toThrow(
    "flow_source",
  );
  if (!job?.assetId || !doc || !n?.assetRefs) throw Error("result");
  const pinned = { ...step, assets: [job.assetId] };
  n.assetRefs.primary = { assetId: "forged" };
  await service.db.write((tx) => persistDocument(tx, "a", doc));
  await expect(service.start(next, undefined, { ...step, assets: ["forged"] })).rejects.toThrow(
    "flow_result",
  );
  n.assetRefs.primary = n.assetRefs["output:0"];
  await service.db.write((tx) => persistDocument(tx, "a", doc));
  await service.start(next, undefined, pinned);
  expect((await wait(next.id))?.referenceIds).toEqual(pinned.assets);
  await service.start(next, undefined, pinned);
  expect(requests.filter((r) => r.method === "POST")).toHaveLength(2);
});

test("URL lists stay in download state, and single generation still takes the first result", async () => {
  const result = {
    data: [{ url: "https://example.invalid/a" }, { url: "https://example.invalid/b" }],
  };
  const model = "gpt-image-2.6-flare";
  expect(media(model, result)?.url).toBe(result.data[0].url);
  const links = media(model, result, true)?.url;
  if (!links) throw Error("links");
  const data = await readOutputs(
    links,
    async (url) => Buffer.from(url),
    new AbortController().signal,
    true,
  );
  expect(data).toEqual(result.data.map((d) => Buffer.from(d.url)));
});

test("completed output slots, metadata and draft survive archive import without stale job IDs", async () => {
  const { service, input, wait, respond, step, read } = await fixture();
  const images = [
    png,
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  ];
  respond(() => Response.json({ data: images.map((b64_json) => ({ b64_json })) }));
  await service.start(input, undefined, step);
  const completed = await wait(input.id);
  expect(completed?.assetIds).toHaveLength(2);
  const original = (await read())?.nodes.find((n) => n.id === input.nodeId);
  expect(original?.props).toMatchObject({
    generationId: input.id,
    runId: step.runId,
    status: "succeeded",
  });
  const backup = await exportArchive(service.db, "a");
  if (!backup) throw Error("export");
  const { item } = await importArchive(service.db, backup.bytes, "results.zip");
  if (!item) throw Error("import");
  await service.db.write(async (tx) => {
    const copy = await loadDocument(tx, item.id);
    const node = copy?.nodes.find((n) => n.type === "processing" && n.assetRefs?.primary);
    if (!node?.assetRefs) throw Error("missing results");
    const refs = node.assetRefs;
    const ids = [refs["output:0"].assetId, refs["output:1"].assetId];
    expect(new Set(ids).size).toBe(2);
    expect(refs.primary.assetId).toBe(ids[0]);
    expect(refs.preview.assetId).toBe(ids[0]);
    const props = node.props as { outputMeta: Record<string, unknown> };
    expect(props).toMatchObject({ draft: { prompt: "original" }, status: "idle", outputCount: 2 });
    expect(props).not.toHaveProperty("generationId");
    expect(props).not.toHaveProperty("runId");
    expect(Object.keys(props.outputMeta).sort()).toEqual([...ids].sort());
    for (const [index, id] of ids.entries()) {
      expect(completed?.assetIds).not.toContain(id);
      expect(copy?.assets.some((a) => a.id === id)).toBeTrue();
      const asset = await readAsset(tx, id);
      expect(Buffer.from(asset?.bytes ?? []).toString("base64")).toBe(images[index]);
      expect(props.outputMeta[id]).toMatchObject({
        kind: "image",
        name: asset?.row.name,
        size: asset?.row.size,
      });
    }
  });
});
