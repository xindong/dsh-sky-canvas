// Adapted from Cindy sky-canvas/packages/preview (MIT).

import type { PreviewRenderer } from "../index.ts";
import { checkSignal, withTimeout } from "./canvas.ts";
import { extensionOf } from "./image-size.ts";

/**
 * 3D 模型预览（modelviewer：mivo-model-viewer/core 的离屏出图，画布页内渲染，只出静态图）。
 *
 * - 格式：GLB / GLTF / OBJ / FBX / STL / PLY / DAE / 3MF / 3DS。ZIP 资源包、实验性的 STEP / VRML 不支持。
 *   单个文件引用的外部贴图读不到，退回默认材质。
 * - 机位：3/4 斜视角，透明背景，正方形出图。一个 WebGL 上下文复用给所有模型，空闲 30 秒释放。
 * - 模型从文件内容直接解析（modelviewer 0.9.1 起不再转 blob: 地址，插件页 CSP 不允许 fetch blob:）；内嵌贴图同样从字节解码。
 * - Draco / Meshopt 压缩的 GLB 需要 WASM 解码器，插件页 CSP 不允许，这类模型出图失败，节点保持文件卡片。
 * - 超过 MAX_BYTES 的文件不出图；出图超过 TIMEOUT 放弃。失败时节点保持文件卡片。
 */
export const MODEL_EXTENSIONS = ["glb", "gltf", "obj", "fbx", "stl", "ply", "dae", "3mf", "3ds"];
const MAX_BYTES = 100 * 1024 * 1024;
const TIMEOUT = 30_000;

type Thumbs = {
  render(options: Record<string, unknown>): Promise<{ blob: Blob; width: number; height: number }>;
  dispose(): void;
};
let thumbs: Promise<Thumbs> | undefined;
const loadThumbs = () =>
  (thumbs ??= import("mivo-model-viewer/core").then((core) => {
    core.setEnabledFormats(MODEL_EXTENSIONS);
    return core.createThumbnailRenderer({ width: 1024, idleMs: 30_000 }) as unknown as Thumbs;
  }));

export const modelThumbnail: PreviewRenderer<ImageBitmap> = {
  id: "model-thumbnail",
  revision: 1,
  runtime: "page",
  // 已导入成普通文件的旧模型（类型没认出来）按文件名也能出图
  kinds: ["model", "file"],
  supports: ({ kind, name }) =>
    MODEL_EXTENSIONS.includes(extensionOf(name)) || (kind === "model" && !name),
  async render({ url, name, bytes, maxEdge, signal }) {
    if (bytes && bytes > MAX_BYTES)
      throw new Error(`模型超过 ${MAX_BYTES / 1024 / 1024} MB，不生成预览`);
    checkSignal(signal);
    const renderer = await loadThumbs();
    checkSignal(signal);
    const size = Math.min(1024, maxEdge);
    const out = await withTimeout(
      renderer.render({
        model: url,
        fileName: name,
        width: size,
        height: size,
        format: "webp",
        quality: 0.9,
        background: "transparent",
        signal,
      }),
      TIMEOUT,
      "模型出图超时",
      signal,
    );
    checkSignal(signal);
    const image = await createImageBitmap(out.blob);
    if (signal?.aborted) {
      image.close();
      checkSignal(signal);
    }
    return {
      blob: out.blob,
      image,
      width: out.width,
      height: out.height,
      intrinsicWidth: out.width,
      intrinsicHeight: out.height,
    };
  },
};

export async function disposeModelRenderer() {
  const current = thumbs;
  thumbs = undefined;
  if (current) await current.then((renderer) => renderer.dispose()).catch(() => undefined);
}
