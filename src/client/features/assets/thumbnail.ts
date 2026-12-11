import type { AssetKind } from "../previews/index.ts";
import { createPagePreviewRegistry, previewKey } from "../previews/page.ts";
import { encode, fitEdge } from "../previews/renderers/canvas.ts";
import type { AssetItem } from "./queries.ts";

const EDGE = 448;
const registry = createPagePreviewRegistry();
const recent = new Map<string, Blob>();
const queue: (() => Promise<void>)[] = [];
let active = 0;

function drain() {
  while (active < 2 && queue.length) {
    const work = queue.shift();
    if (!work) return;
    active++;
    void work().finally(() => {
      active--;
      drain();
    });
  }
}

export function loadAssetThumbnail(
  asset: AssetItem,
  signal: AbortSignal,
): Promise<Blob | undefined> {
  return new Promise((resolve, reject) => {
    queue.push(async () => {
      try {
        signal.throwIfAborted();
        const blob = recent.get(asset.assetId) ?? (await thumbnail(asset, signal));
        signal.throwIfAborted();
        if (blob) {
          recent.delete(asset.assetId);
          recent.set(asset.assetId, blob);
          if (recent.size > 80) {
            const oldest = recent.keys().next().value;
            if (oldest !== undefined) recent.delete(oldest);
          }
        }
        resolve(blob);
      } catch (cause) {
        reject(cause);
      }
    });
    drain();
  });
}

async function thumbnail(asset: AssetItem, signal: AbortSignal) {
  const renderer = registry.find(asset.kind as AssetKind, asset.mime, "page", asset.name);
  if (!renderer) return;
  const base = `/sky-canvas/api/assets/${encodeURIComponent(asset.assetId)}`;
  const pageKey = previewKey(renderer);
  const preview = `${base}/preview?key=library-${EDGE}-${pageKey}-r1`;
  const cached = await fetch(`${preview}&fallback=${pageKey}`, { signal });
  if (cached.status === 200 && cached.headers.get("X-Sky-Preview-Key") !== pageKey)
    return cached.blob();
  if (cached.status !== 200 && cached.status !== 204) return;

  const url = `${base}/content`;
  const source =
    cached.status === 200
      ? await createImageBitmap(await cached.blob())
      : asset.kind === "image"
        ? await decodeImage(asset, url, signal)
        : await renderBitmap(asset, renderer, url, signal);
  if (!source) return;
  try {
    signal.throwIfAborted();
    const { width, height } = fitEdge(source.width, source.height, EDGE);
    const output = await encode(source, width, height, 0.8);
    output.image.close();
    signal.throwIfAborted();
    const form = new FormData();
    form.set("file", output.blob, "thumbnail.webp");
    form.set("meta", JSON.stringify({ width, height }));
    // Keep this slot until the small thumbnail has reached the persistent cache.
    await fetch(preview, { method: "PUT", body: form, signal }).catch(() => undefined);
    return output.blob;
  } finally {
    source.close();
  }
}

async function decodeImage(asset: AssetItem, url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) return;
  const blob = await response.blob();
  signal.throwIfAborted();
  if (asset.width && asset.height && Math.max(asset.width, asset.height) > EDGE) {
    const size = fitEdge(asset.width, asset.height, EDGE);
    return createImageBitmap(blob, {
      resizeWidth: size.width,
      resizeHeight: size.height,
      resizeQuality: "high",
    });
  }
  return createImageBitmap(blob);
}

async function renderBitmap(
  asset: AssetItem,
  renderer: NonNullable<ReturnType<typeof registry.find>>,
  url: string,
  signal: AbortSignal,
) {
  const output = await renderer.render({
    url,
    kind: asset.kind as AssetKind,
    mime: asset.mime,
    name: asset.name,
    bytes: asset.bytes,
    maxEdge: EDGE,
    page: 1,
    signal,
  });
  if (output.image) {
    void output.blobPromise?.catch(() => undefined);
    return output.image;
  }
  const blob = output.blob ?? (await output.blobPromise);
  if (blob) return createImageBitmap(blob);
}
