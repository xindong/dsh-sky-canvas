import { expect, test } from "bun:test";
import { downloadName } from "./download-name.js";
import { protocols, requestSchema } from "./generation.js";
import { capability } from "./model-spec.js";

test("every offered model has an official definition", () => {
  for (const { models } of Object.values(protocols))
    for (const model of models) expect(() => capability(model)).not.toThrow();
  expect(Object.keys(capability("gpt-image-2.6-flare").hints)).toEqual(["ratio", "resolution"]);
  expect(Object.keys(capability("doubao-seedance-2-5-260628").hints)).toContain("duration");
});

test("wishes are free text, but only for fields the model kind has", () => {
  const request = (params: Record<string, string>) =>
    requestSchema.safeParse({
      id: crypto.randomUUID(),
      canvasId: "a",
      providerId: crypto.randomUUID(),
      model: "gpt-image-2.6-flare",
      prompt: "test",
      sources: [],
      params,
    }).success;
  expect(request({ ratio: "2.35:1", resolution: "1920x816" })).toBe(true);
  expect(request({ duration: "5" })).toBe(false);
});

test("downloads always get a suffix the system can open", () => {
  expect(downloadName("GPT 2.6 Flare d5e78ceb", "image/png")).toBe("GPT 2.6 Flare d5e78ceb.png");
  expect(downloadName("Seedance 2.5", "video/mp4")).toBe("Seedance 2.5.mp4");
  expect(downloadName("photo.JPG", "image/jpeg")).toBe("photo.JPG");
  expect(downloadName("a/b:c", "audio/mpeg")).toBe("a b c.mp3");
  expect(downloadName("unknown", "application/x-thing")).toBe("unknown");
});
