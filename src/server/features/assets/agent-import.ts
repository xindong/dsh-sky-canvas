import { imageSize } from "image-size";
import type { AssetImportService, ImportedAsset } from "pixiboardjs/capabilities";
import type { BoardDocument } from "pixiboardjs/core";
import {
  IMPORT_LIMIT,
  importedMetadata,
  readSource,
  type Source,
  sourceKey,
  sourceSchema,
} from "./sources.js";
import { type AssetTransaction, assetRecord, readAsset, registerAsset } from "./storage.js";

export type PreparedImports = Map<string, Awaited<ReturnType<typeof readSource>>>;
/** Preparation touches no SQLite state; the whole SDK batch is committed or rolled back later. */
export async function prepareImports(raw: unknown, cwd?: string, signal?: AbortSignal) {
  const prepared: PreparedImports = new Map();
  if (!raw || typeof raw !== "object" || !("nodes" in raw) || !Array.isArray(raw.nodes))
    return prepared;
  let total = 0;
  for (const node of raw.nodes) {
    if (!node || typeof node !== "object") continue;
    const source: Source | undefined = node.source
      ? sourceSchema.parse(node.source)
      : typeof node.path === "string"
        ? { type: "file", path: node.path, fileName: node.fileName, mimeType: node.mimeType }
        : typeof node.content === "string" && node.type !== "text"
          ? {
              type: "content",
              content: node.content,
              fileName: node.fileName,
              mimeType: node.mimeType,
            }
          : undefined;
    if (!source) continue;
    if (source.type === "url" && source.url.startsWith("sky-result:")) continue;
    const key = sourceKey(source);
    if (prepared.has(key)) continue;
    const value = await readSource(source, cwd, signal);
    if (!value.bytes.length || value.bytes.length > IMPORT_LIMIT)
      throw new Error("素材为空或超过 64 MiB");
    total += value.bytes.length;
    if (total > 256 * 1024 * 1024) throw new Error("单批导入超过 256 MiB");
    prepared.set(key, value);
  }
  return prepared;
}
export function agentAssetServices(
  tx: AssetTransaction,
  document: BoardDocument,
  prepared: PreparedImports,
) {
  const importer: AssetImportService = async (request, options): Promise<ImportedAsset> => {
    options.signal?.throwIfAborted();
    if (request.source.type === "url" && request.source.url.startsWith("sky-result:")) {
      const id = request.source.url.slice("sky-result:".length);
      const result = await readAsset(tx, id);
      if (
        !result ||
        result.row.kind !== request.nodeType ||
        !["image", "audio", "video"].includes(request.nodeType)
      )
        throw Error("生成素材不存在或类型不符");
      const asset = result.row;
      return {
        asset: assetRecord(asset),
        assetRefs: { primary: { assetId: id, variant: "original" } },
        width: asset.width ?? undefined,
        height: asset.height ?? undefined,
        props: { name: asset.name, mimeType: asset.mime, size: asset.size },
        previewStatus: asset.kind === "image" ? "ready" : "unsupported",
      };
    }
    let value = prepared.get(sourceKey(request.source));
    // Asset text edits produce a new inline original after reading the existing original.
    if (!value && request.source.type === "content")
      value = {
        bytes: Buffer.from(request.source.content),
        name: request.source.fileName,
        mime: request.source.mimeType,
      };
    if (!value) throw new Error("素材未预读取，拒绝在事务内访问网络或工作目录");
    if (value.bytes.length > IMPORT_LIMIT) throw new Error("素材超过 64 MiB");
    const input = importedMetadata(
      request.nodeType,
      request.name ?? request.source.fileName ?? value.name,
      request.mimeType ?? request.source.mimeType ?? value.mime,
    );
    let dimensions: { width?: number; height?: number } = {
      width: request.width,
      height: request.height,
    };
    if (request.nodeType === "image") {
      const size = imageSize(value.bytes);
      if (!request.mimeType && !request.source.mimeType && size.type)
        input.mime = "image/" + size.type;
      dimensions = { width: request.width ?? size.width, height: request.height ?? size.height };
    }
    const asset = await registerAsset(tx, { ...input, ...dimensions }, value.bytes);
    return {
      asset: assetRecord(asset),
      assetRefs: { primary: { assetId: asset.id, variant: "original" } },
      ...dimensions,
      props: { name: asset.name, mimeType: asset.mime, size: asset.size },
      previewStatus: asset.kind === "image" ? "ready" : "unsupported",
    };
  };
  return {
    import: importer,
    readText: async ({ assetId }: { assetId: string }) => {
      if (!document.assets.some((r) => r.id === assetId)) throw new Error("素材不属于当前画布");
      const asset = await readAsset(tx, assetId);
      if (!asset || asset.row.size > 2 * 1024 * 1024) throw new Error("文字原件不存在或超过 2 MiB");
      return Buffer.from(asset.bytes).toString("utf8");
    },
  };
}
