import { type PreviewMeta, previewMetaSchema } from "../../../shared/schemas/preview.schema.ts";
import { translate } from "../../i18n/index.ts";
import { PreviewTextureCache } from "./cache.ts";
import { createPagePreviewRegistry, previewKey } from "./page.ts";

export type AssetInfo = Partial<PreviewMeta> & {
  kind?: string;
  mime?: string;
  name?: string;
  bytes?: number;
  intrinsicWidth?: number;
  intrinsicHeight?: number;
};
const urlFor = (id: string) => "/sky-canvas/api/assets/" + encodeURIComponent(id);
export function createPreviewService(_host: HTMLElement) {
  const registry = createPagePreviewRegistry();
  const infos = new Map<string, AssetInfo>();
  const metadata = new Map<string, Promise<AssetInfo>>();
  const listeners = new Map<string, Set<() => void>>();
  const cache = new PreviewTextureCache();
  const controller = new AbortController();
  const signal = controller.signal;
  let running = 0;
  const waiting: (() => void)[] = [];
  const limited = async <T>(work: () => Promise<T>) => {
    if (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
    try {
      signal.throwIfAborted();
      return await work();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
  const info = (id: string) => {
    let pending = metadata.get(id);
    if (!pending) {
      pending = fetch(urlFor(id), { signal }).then(async (response) => {
        if (!response.ok) throw new Error(translate("preview.missingAsset"));
        const { item } = await response.json();
        const value: AssetInfo = {
          ...item,
          intrinsicWidth: item.width,
          intrinsicHeight: item.height,
        };
        infos.set(id, { ...value, ...infos.get(id) });
        return value;
      });
      metadata.set(id, pending);
      void pending.catch(() => metadata.delete(id));
    }
    return pending;
  };
  const store = async (id: string, key: string, page: number, blob: Blob, meta: PreviewMeta) => {
    signal.throwIfAborted();
    const body = new FormData();
    body.set("file", blob, "preview.webp");
    body.set("meta", JSON.stringify(meta));
    const response = await fetch(
      urlFor(id) + "/preview?" + new URLSearchParams({ key, page: String(page) }),
      { method: "PUT", body, signal },
    );
    if (!response.ok) throw new Error("预览缓存写入失败");
  };
  const load = async (id: string, page: number) => {
    const asset = await info(id);
    const renderer = registry.find(asset.kind as never, asset.mime ?? "", "page", asset.name);
    if (!renderer) return undefined;
    const key = previewKey(renderer);
    const query = new URLSearchParams({ key, page: String(page) });
    const response = await fetch(urlFor(id) + "/preview?" + query, { signal });
    if (response.ok) {
      const meta = previewMetaSchema.safeParse(
        JSON.parse(response.headers.get("X-Sky-Preview-Meta") ?? "null"),
      );
      if (meta.success) infos.set(id, { ...infos.get(id), ...meta.data });
      return createImageBitmap(await response.blob());
    }
    if (response.status !== 404) throw new Error("读取预览缓存失败");
    return limited(async () => {
      const out = await renderer.render({
        url: urlFor(id) + "/content",
        kind: asset.kind as never,
        mime: asset.mime ?? "",
        name: asset.name,
        bytes: asset.bytes,
        maxEdge: ["model", "audio"].includes(asset.kind ?? "") ? 1024 : 2048,
        page,
        signal,
      });
      if (signal.aborted) {
        out.image?.close();
        signal.throwIfAborted();
      }
      const meta = previewMetaSchema.parse({
        width: out.width,
        height: out.height,
        intrinsicWidth: out.intrinsicWidth,
        intrinsicHeight: out.intrinsicHeight,
        duration: out.duration,
        pageCount: out.pageCount,
      });
      infos.set(id, { ...infos.get(id), ...meta });
      const encoded = out.blobPromise ?? (out.blob ? Promise.resolve(out.blob) : undefined);
      if (encoded && !out.useOriginal)
        void encoded.then((blob) => store(id, key, page, blob, meta)).catch(() => undefined);
      return out.image ?? (encoded ? createImageBitmap(await encoded) : undefined);
    });
  };
  return {
    knownInfo: (id: string) => infos.get(id),
    originalUrl: async (id: string) => {
      await info(id);
      return urlFor(id) + "/content";
    },
    acquireTexture: (ref: { assetId: string; variant?: string }, page = 1) =>
      cache.acquire(ref.assetId + ":" + page, () => load(ref.assetId, page)),
    onTextureReplaced(id: string, fn: () => void) {
      let set = listeners.get(id);
      if (!set) {
        set = new Set();
        listeners.set(id, set);
      }
      set.add(fn);
      return () => {
        set.delete(fn);
        if (!set.size) listeners.delete(id);
      };
    },
    async captureVideoFrame(id: string, video: HTMLVideoElement) {
      if (video.seeking || video.readyState < 2) return;
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 2048 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) => (value ? resolve(value) : reject(new Error("帧编码失败"))),
          "image/webp",
          0.9,
        ),
      );
      const asset = await info(id);
      const renderer = registry.find("video", asset.mime ?? "", "page", asset.name);
      if (!renderer) return;
      await store(id, previewKey(renderer), 1, blob, {
        width: canvas.width,
        height: canvas.height,
        intrinsicWidth: video.videoWidth,
        intrinsicHeight: video.videoHeight,
        duration: video.duration,
      });
      cache.invalidate(id + ":1");
      for (const fn of listeners.get(id) ?? []) fn();
    },
    destroy() {
      controller.abort();
      cache.destroy();
      listeners.clear();
    },
  };
}
export type PreviewService = ReturnType<typeof createPreviewService>;
