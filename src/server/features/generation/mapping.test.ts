import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { key, setup } from "./fixture.js";

const model = "gpt-image-2.6-flare";
const id = "openai/gpt-image-2.6-flare";
const mapping = { enabled: true, entries: [{ model, id }] };

test("catalog refresh matches the complete mapped ID and returns built-in names", async () => {
  const { api, config, requests, respond } = await setup();
  const other = config.models[1];
  async function verify(ids: string[], enabled = true) {
    respond(() => Response.json({ data: ids.map((id) => ({ id })) }));
    const result = await api("providers", {
      op: "verify",
      config: { ...config, mapping: { ...mapping, enabled } },
    });
    expect(result.ok).toBe(true);
    expect(requests.at(-1)?.url).toEndWith("/models");
    return result.json();
  }
  expect(await verify([id, other])).toEqual({ models: [model, other] });
  expect(await verify([id.toUpperCase(), `${id}-v2`, `alt/${id}`])).toEqual({ models: [] });
  expect(await verify([id], false)).toEqual({ models: [] });
  expect(await verify([model], false)).toEqual({ models: [model] });
});

test("each connection sends its own ID while jobs and history keep the built-in model", async () => {
  const { api, config, input, requests, service, wait } = await setup();
  const other = { ...config, id: randomUUID(), name: "second" };
  const mapped = { ...config, mapping };
  expect((await api("providers", { op: "save", config: mapped })).ok).toBe(true);
  expect((await api("providers", { op: "save", config: other, key })).ok).toBe(true);
  expect(await service.catalog.list()).toContainEqual(mapped);
  async function generate(providerId: string, expected: string, sources: string[] = []) {
    const job = await service.start({ ...input, providerId, id: randomUUID(), model, sources });
    const done = await wait(job.id);
    expect(done).toMatchObject({ status: "succeeded", providerId, model });
    const request = requests.at(-1);
    expect(request?.url).toEndWith(sources.length ? "/images/edits" : "/images/generations");
    expect(await request?.json()).toMatchObject({ model: expected });
    if (!done?.nodeId) throw Error("missing generated node");
    return done.nodeId;
  }
  const source = await generate(config.id, id);
  await generate(other.id, model);
  await generate(config.id, id, [source]);
  const disabled = { ...config, mapping: { ...mapping, enabled: false } };
  expect((await api("providers", { op: "save", config: disabled })).ok).toBe(true);
  await generate(config.id, model);
  const history = await service.history();
  expect(history.map((job) => job.model)).toEqual([model, model, model, model]);
});

test("a connection rejects duplicate built-ins, duplicate IDs and unsupported models", async () => {
  const { config, api } = await setup();
  for (const extra of [
    { model, id: "another" },
    { model: config.models[1], id },
    { model: "eleven_v4", id: "speech" },
  ]) {
    const mapping = { enabled: true, entries: [{ model, id }, extra] };
    const result = await api("providers", { op: "save", config: { ...config, mapping } });
    expect(result.status).toBe(400);
  }
});

for (const protocol of ["Gemini", "Ark", "ElevenLabs"] as const) {
  test(protocol + " submits the exact provider ID in its protocol field", async () => {
    const { api, service, config, input, requests, respond, wait } = await setup(protocol);
    const id = "vendor/Custom-ID.2";
    const mapping = { enabled: true, entries: [{ model: input.model, id }] };
    expect((await api("providers", { op: "save", config: { ...config, mapping } })).ok).toBe(true);
    respond(() => new Response(null, { status: 400 }));
    await service.start({
      ...input,
      params: protocol === "ElevenLabs" ? { voice: "example" } : {},
    });
    await wait(input.id);
    expect(requests).toHaveLength(1);
    if (protocol === "Gemini")
      expect(requests[0].url).toEndWith("/models/" + id + ":generateContent");
    else
      expect(await requests[0].json()).toMatchObject({
        [protocol === "Ark" ? "model" : "model_id"]: id,
      });
  });
}
