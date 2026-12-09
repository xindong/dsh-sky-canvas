import { expect, test } from "bun:test";
import { PreviewRegistry, type PreviewRenderer, previewKey } from "./index.ts";
import { fitImagePreviewSize } from "./renderers/image-size.ts";

const renderer = (id: string, supports?: PreviewRenderer["supports"]): PreviewRenderer => ({
  id,
  revision: 1,
  kinds: ["file"],
  runtime: "page",
  supports,
  async render() {
    return { width: 1, height: 1 };
  },
});

test("preview registry routes by runtime and file format, overrides and unregisters predictably", () => {
  const registry = new PreviewRegistry();
  registry.register(renderer("file"));
  const unregister = registry.register(renderer("pdf", ({ mime }) => mime === "application/pdf"));
  expect(registry.find("file", "application/pdf", "page")?.id).toBe("pdf");
  expect(registry.find("file", "application/zip", "page")?.id).toBe("file");
  expect(registry.find("file", "application/pdf", "node")).toBeUndefined();
  expect(registry.keys("page")).toEqual({ file: ["file-r1", "pdf-r1"] });
  unregister();
  unregister();
  expect(registry.find("file", "application/pdf", "page")?.id).toBe("file");
  expect(() => registry.register(renderer("file"))).toThrow("重复注册");
  expect(() => registry.register(renderer("Bad ID"))).toThrow("id 无效");
  expect(previewKey({ id: "pdf", revision: 2 })).toBe("pdf-r2");
});

test("Cindy image budget preserves small originals and bounds panorama/retina texture memory", () => {
  expect(fitImagePreviewSize(1920, 1080, 1_500_000)).toEqual({
    width: 1920,
    height: 1080,
    resize: false,
    useOriginal: true,
  });
  expect(fitImagePreviewSize(1920, 1080, 5_000_000)).toEqual({
    width: 1920,
    height: 1080,
    resize: false,
    useOriginal: false,
  });
  expect(fitImagePreviewSize(1200, 9600, 3_000_000)).toEqual({
    width: 512,
    height: 4096,
    resize: true,
    useOriginal: false,
  });
  const result = fitImagePreviewSize(4096, 4096, 5_000_000);
  expect(result.width).toBe(result.height);
  expect(result.width * result.height).toBeLessThanOrEqual(2048 * 1536 + 4096);
});
