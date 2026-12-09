import { randomUUID } from "node:crypto";
import { chmod, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { filesSchema } from "../../../shared/schemas/agent.schema.js";
import type { CanvasDatabase } from "../../db/index.js";
import { readAsset } from "../assets/storage.js";
import { loadDocument } from "./documents.js";

/** Original exports are immutable, content-addressed copies, never writable database originals. */
export async function inspectFiles(
  database: CanvasDatabase,
  canvasId: string,
  raw: unknown,
  exportDir: string,
  signal?: AbortSignal,
) {
  const { ids } = filesSchema.parse(raw);
  const snapshots = await database.write(async (tx) => {
    const document = await loadDocument(tx, canvasId);
    if (!document) throw new Error("canvas_not_found");
    return ids.map((id) => {
      const node = document.nodes.find((n) => n.id === id);
      const assetId = node?.assetRefs?.primary?.assetId;
      return { id, node, assetId };
    });
  });
  const items = [];
  await mkdir(exportDir, { recursive: true });
  for (const { id, node, assetId } of snapshots) {
    const asset = assetId ? await database.write((tx) => readAsset(tx, assetId)) : undefined;
    signal?.throwIfAborted();
    if (!node) {
      items.push({ id, ok: false, error: "节点不存在" });
      continue;
    }
    if (!asset) {
      const props =
        node.props && typeof node.props === "object" && !Array.isArray(node.props)
          ? node.props
          : {};
      const text = typeof props.text === "string" ? props.text : undefined;
      items.push(
        text === undefined
          ? { id, ok: false, type: node.type, error: "这个节点没有文件" }
          : {
              id,
              ok: true,
              type: node.type,
              text: text.slice(0, 20000),
              text_truncated: text.length > 20000,
              note: "文字节点没有文件，内容见 text",
            },
      );
      continue;
    }
    const path = resolve(join(exportDir, asset.row.objectHash + extension(asset.row.name)));
    try {
      const temporary = path + "." + randomUUID() + ".part";
      try {
        await writeFile(temporary, asset.bytes, { flag: "wx", mode: 0o444 });
        await chmod(temporary, 0o444);
        await rename(temporary, path);
      } finally {
        await rm(temporary, { force: true });
      }
      const textual =
        ["markdown", "html", "text-file"].includes(asset.row.kind) ||
        asset.row.mime.startsWith("text/");
      const text =
        textual && asset.row.size <= 2 * 1024 * 1024
          ? Buffer.from(asset.bytes).toString("utf8")
          : undefined;
      items.push({
        id,
        ok: true,
        type: node.type,
        name: asset.row.name,
        mime: asset.row.mime,
        bytes: asset.row.size,
        path,
        read_only: true,
        ...(text === undefined
          ? {}
          : { text: text.slice(0, 20000), text_truncated: text.length > 20000 }),
        note: "原件副本只读；需要改动时创建新节点。视频/PDF/3D 预览尚未迁移。",
      });
    } catch (cause) {
      items.push({ id, ok: false, error: String(cause) });
    }
  }
  return { canvas_id: canvasId, ok: true, data: { type: "files", items } };
}
function extension(name: string) {
  const ext = name.match(/\.[a-zA-Z0-9]{1,10}$/)?.[0];
  return ext?.toLowerCase() ?? ".bin";
}
