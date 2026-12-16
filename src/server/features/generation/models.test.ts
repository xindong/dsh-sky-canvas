import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { capability, requestSchema } from "../../../shared/schemas/generation.js";
import { jobs, providers } from "../../db/schema.js";
import { compilerModel, png, setup } from "./fixture.js";

for (const protocol of ["Gemini", "Ark"] as const) {
  test(protocol + " discovers aliases and sends native text and reference requests", async () => {
    const google = protocol === "Gemini";
    const settings: Record<string, string> = google
      ? { imageSize: "4K", aspectRatio: "4:5" }
      : { size: "4K" };
    // Required fields are placeholders: only the settings reach the vendor.
    const answer = compilerModel({
      status: "ready",
      input: google
        ? {
            contents: [{ parts: [{ text: "$PROMPT" }] }],
            generationConfig: { responseModalities: ["IMAGE"], imageConfig: settings },
          }
        : { prompt: "$PROMPT", ...settings },
    });
    const { service, config, api, respond, input, requests, wait } = await setup(
      protocol,
      answer.compiler,
    );
    const model = google ? "gemini-nano-banana-2.1" : "doubao-seedream-5-5-261028";
    const alias = google ? "google/gemini-nano-banana-2.1" : "bytedance-seed/seedream-5-5";
    const mivo = google ? "GEMINI_NANO_BANANA_2_1" : "Seedream_5_5";
    for (const id of [model, alias, mivo]) {
      respond(() =>
        Response.json(google ? { models: [{ name: "models/" + id }] } : { data: [{ id }] }),
      );
      expect(await (await api("providers", { config, op: "verify" })).json()).toEqual({
        models: [model],
      });
    }
    const params = { ratio: "4:5", resolution: "4K" };
    let sources: string[] = [];
    for (const edit of [false, true]) {
      respond(() =>
        Response.json(
          google
            ? {
                candidates: [
                  {
                    content: {
                      parts: [
                        { thought: true, inlineData: { data: "skip" } },
                        { inlineData: { data: png } },
                      ],
                    },
                  },
                ],
              }
            : { data: [{ b64_json: png }] },
        ),
      );
      const job = await service.start({
        ...input,
        id: randomUUID(),
        model: edit ? alias : model,
        sources,
        params,
      });
      const done = await wait(job.id);
      expect(done?.assetId).toBeTruthy();
      expect(done?.model).toBe(model);
      if (!job.nodeId) throw Error("missing canvas node");
      sources = [job.nodeId];
      const req = requests.at(-1);
      if (!req) throw Error("request missing");
      const body = await req.json();
      if (google) {
        expect(req.url).toEndWith("/models/" + model + ":generateContent");
        expect(body.generationConfig.imageConfig).toEqual(settings);
        expect(body.contents[0].parts).toEqual([
          ...(edit ? [{ inlineData: { mimeType: "image/png", data: png } }] : []),
          { text: "test" },
        ]);
      } else {
        expect(req.url).toEndWith("/images/generations");
        expect(body).toEqual({
          model,
          prompt: "test",
          size: "4K",
          response_format: "b64_json",
          watermark: false,
          ...(edit ? { image: ["data:image/png;base64," + png] } : {}),
        });
      }
    }
    expect(answer.asked[0]).toContain("期望画幅比例：4:5");
    expect(answer.asked[0]).toContain("期望分辨率/清晰度：4K");
    const limit = google ? 14 : 10;
    expect(capability(model).maxImages).toBe(limit);
    expect(
      requestSchema.safeParse({ ...input, model, sources: Array(limit + 1).fill("img") }).success,
    ).toBe(false);
  });
}
test("legacy settings and defaults cannot re-enable retired models; previous assets remain readable", async () => {
  const { service, input, api, config, requests, wait } = await setup();
  const job = await service.start(input);
  const done = await wait(job.id);
  if (!done?.assetId) throw Error("asset missing");
  const retired = ["gpt-image-1", "gpt-image-1.5"];
  const legacy = { ...config, models: [...retired, ...config.models] };
  await service.db.write(async (tx) => {
    await tx.update(providers).set({ config: legacy });
    await tx.update(jobs).set({ data: { ...done, model: retired[0] } });
  });
  expect((await service.catalog.list())[0].models).toEqual(config.models);
  expect((await service.catalog.lookup(config.id)).config.models).toEqual(config.models);
  expect(await (await api("providers", { op: "save", config: legacy })).json()).toEqual({
    models: config.models,
  });
  for (const model of retired)
    expect((await api("start", { ...input, id: randomUUID(), model })).status).toBe(400);
  expect(requests.length).toBe(1);
  expect(await (await api("history")).json()).toMatchObject([
    { model: retired[0], assetId: done.assetId },
  ]);
  const result = await api("../assets/" + done.assetId + "/content");
  expect(Buffer.from(await result.arrayBuffer()).toString("base64")).toBe(png);
});
