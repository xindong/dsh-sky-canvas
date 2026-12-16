import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { protocols } from "../../../shared/schemas/generation.js";
import { providers } from "../../db/schema.js";
import { loadDocument, persistDocument } from "../canvases/documents.js";
import { cleanup, compilerModel, key, png, setup } from "./fixture.js";
import { Generation } from "./service.js";

test("provider verify, edit, remove, no key disclosure or redirection", async () => {
  const { api, config, service, requests } = await setup();
  expect(await (await api("providers", { op: "verify", config })).json()).toEqual({
    models: ["gpt-image-2.6-flare"],
  });
  expect(requests[0].headers.get("authorization")).toBe("Bearer " + key);
  expect(
    (await api("providers", { op: "save", config: { ...config, base: config.base + "/other" } }))
      .status,
  ).toBe(400);
  expect((await api("providers", { op: "save", config: { ...config, models: [] } })).ok).toBe(true);
  expect(await (await api("providers")).text()).not.toContain(key);
  expect(
    JSON.stringify(await service.db.read(async (tx) => tx.select().from(providers))),
  ).not.toContain(key);
  await api("remove/" + config.id, {});
  expect(await service.catalog.list()).toEqual([]);
});
test("same request once, image edit, link, originating canvas", async () => {
  const { input, service, requests, wait, api } = await setup();
  await Promise.all([service.start(input), api("start", input)]);
  const image = await wait(input.id);
  if (!image?.nodeId) throw Error("no image");
  expect(image.status).toBe("succeeded");
  const edit = await service.start({ ...input, id: randomUUID(), sources: [image.nodeId] });
  expect((await wait(edit.id))?.assetId).toBeTruthy();
  expect(requests.length).toBe(2);
  expect(requests[1].url).toEndWith("/images/edits");
  expect(await requests[1].text()).toContain(png);
  const doc = (id: string) => service.db.write((tx) => loadDocument(tx, id));
  expect((await doc("b"))?.nodes).toHaveLength(0);
  expect((await doc("a"))?.metadata?.connections).toMatchObject([
    { source: image.nodeId, target: edit.nodeId },
  ]);
});
test("4xx, ambiguous receipt, and cancel are distinct", async () => {
  const { service, input, respond, wait } = await setup();
  for (const [status, result] of [
    [401, "failed"],
    [504, "unknown"],
    [200, "cancelled"],
  ] as const) {
    respond(() => new Response(key, { status }));
    const j = await service.start({ ...input, id: randomUUID() });
    if (status === 200) await service.action(j.id, "cancel");
    expect((await wait(j.id))?.status).toBe(result);
  }
});
test("restart follows remote id, retry download never regenerates", async () => {
  const { service, input, respond, requests } = await setup("Ark");
  respond((req) => Response.json(req.method === "POST" ? { id: "task01" } : { status: "running" }));
  const j = await service.start({ ...input, model: protocols.Ark.models[1] });
  for (let i = 0; i < 100 && (await service.get(j.id))?.data.status !== "running"; i++)
    await delay(5);
  service.dispose();
  respond(() =>
    Response.json({
      status: "succeeded",
      content: { video_url: "https://example.org/mock?secret" },
    }),
  );
  let fail = true;
  const resumed = new Generation(
    service.catalog,
    async () => {
      if (fail) throw Error("offline");
      return Buffer.from("0000ftypmock");
    },
    5,
  );
  cleanup.unshift(() => resumed.dispose());
  await resumed.recover();
  const wait = () => resumed.wait(j.id, AbortSignal.timeout(2000));
  expect((await wait())?.status).toBe("retry");
  expect(JSON.stringify(await resumed.get(j.id))).not.toContain("?secret");
  fail = false;
  expect(await resumed.action(j.id, "download")).toBe(true);
  expect((await wait())?.status).toBe("succeeded");
  expect(requests.filter((r) => r.method === "POST")).toHaveLength(1);
});

test("Gemini, Ark and ElevenLabs payloads and media", async () => {
  for (const protocol of ["Gemini", "Ark", "ElevenLabs"] as const) {
    const { service, input, requests, respond, wait } = await setup(protocol);
    const voice = "sample_voice";
    if (protocol === "Gemini")
      respond(() =>
        Response.json({ candidates: [{ content: { parts: [{ inlineData: { data: png } }] } }] }),
      );
    if (protocol === "ElevenLabs")
      respond(() => Response.json({ audio_base64: Buffer.from("ID3mock").toString("base64") }));
    await service.start({ ...input, params: protocol === "ElevenLabs" ? { voice } : {} });
    expect((await wait(input.id))?.status).toBe("succeeded");
    const auth = protocols[protocol].auth;
    expect(requests[0].headers.get(auth === "bearer" ? "authorization" : auth)).toContain(key);
  }
});
test("a draft node runs in place and keeps its panel input", async () => {
  const { service, input, wait } = await setup();
  const first = await service.start(input);
  await wait(first.id);
  const doc = () => service.db.write((tx) => loadDocument(tx, input.canvasId));
  // A finished node is media now and must never be overwritten.
  expect(service.start({ ...input, id: randomUUID(), nodeId: first.nodeId })).rejects.toThrow();
  await service.db.write(async (tx) => {
    const next = await loadDocument(tx, input.canvasId);
    if (!next) throw Error("canvas");
    next.nodes.push({
      ...next.nodes[0],
      id: "PRC_draft",
      type: "processing",
      x: 900,
      assetRefs: undefined,
      props: { status: "idle", draft: { intent: "hi" } },
    });
    await persistDocument(tx, input.canvasId, next);
  });
  const job = await service.start({ ...input, id: randomUUID(), nodeId: "PRC_draft" });
  expect(job.nodeId).toBe("PRC_draft");
  expect((await wait(job.id))?.status).toBe("succeeded");
  expect((await doc())?.nodes.find((n) => n.id === "PRC_draft")).toMatchObject({
    type: "image",
    x: 900,
    props: { generationId: job.id },
  });
});

test("a refusal fails once and an uncertain answer is never resubmitted", async () => {
  for (const [status, expected] of [
    [429, "failed"],
    [400, "failed"],
    [500, "unknown"],
  ] as const) {
    const { service, input, requests, respond, wait } = await setup();
    respond(() => Response.json({ error: { message: "no" } }, { status }));
    const before = requests.length;
    const job = await service.start(input);
    expect((await wait(job.id))?.status).toBe(expected);
    expect(requests.length - before).toBe(1);
  }
});

test("typed wishes are compiled; a failed compile never reaches the vendor", async () => {
  const good = compilerModel({ status: "ready", input: { prompt: "$PROMPT", size: "1280x720" } });
  const ok = await setup("OpenAI", good.compiler);
  const sent = await ok.service.start({ ...ok.input, params: { ratio: "16:9" } });
  const done = await ok.wait(sent.id);
  expect(done).toMatchObject({ status: "succeeded", compiled: { size: "1280x720" } });
  expect(await ok.requests.at(-1)?.json()).toMatchObject({ prompt: "test", size: "1280x720" });
  // Outside the definition's pixel limits on every repair attempt.
  const bad = compilerModel({ status: "ready", input: { prompt: "$PROMPT", size: "64x64" } });
  for (const compiler of [bad.compiler, undefined]) {
    const run = await setup("OpenAI", compiler);
    const before = run.requests.length;
    const job = await run.service.start({ ...run.input, params: { resolution: "4K" } });
    expect((await run.wait(job.id))?.status).toBe("failed");
    expect(run.requests.length).toBe(before);
  }
  expect(bad.asked.length).toBeGreaterThan(1);
});
