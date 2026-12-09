import { open, realpath } from "node:fs/promises";
import { basename, isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";
import { assetInputSchema } from "../../../shared/schemas/asset.schema.js";

const meta = { fileName: z.string().max(255).optional(), mimeType: z.string().max(255).optional() };
export const sourceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("content"), content: z.string().max(32_000_000), ...meta }),
  z.object({ type: z.literal("file"), path: z.string().min(1).max(4096), ...meta }),
  z.object({ type: z.literal("url"), url: z.string().url().max(8192), ...meta }),
]);
export type Source = z.infer<typeof sourceSchema>;
export const sourceKey = (raw: unknown) => {
  const source = sourceSchema.parse(raw);
  return (
    source.type +
    ":" +
    (source.type === "url" ? source.url : source.type === "file" ? source.path : source.content)
  );
};
export const IMPORT_LIMIT = 64 * 1024 * 1024;
export async function readSource(source: Source, cwd?: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (source.type === "content")
    return { bytes: Buffer.from(source.content), name: source.fileName, mime: source.mimeType };
  if (source.type === "file") {
    if (!cwd) throw new Error("文件导入需要当前会话的本地工作目录，请改用 content 或 HTTP(S) URL");
    const root = await realpath(cwd);
    const path = await realpath(resolve(root, source.path));
    const rel = relative(root, path);
    if (rel === ".." || rel.startsWith("../") || isAbsolute(rel))
      throw new Error("文件必须位于当前会话工作目录内");
    const file = await open(path, "r");
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > IMPORT_LIMIT)
        throw new Error("文件不是普通文件或超过 64 MiB");
      const bytes = Buffer.alloc(Math.min(info.size + 1, IMPORT_LIMIT + 1));
      let size = 0;
      while (size < bytes.length) {
        signal?.throwIfAborted();
        const part = await file.read(bytes, size, bytes.length - size, null);
        if (!part.bytesRead) break;
        size += part.bytesRead;
      }
      if (size > info.size || size > IMPORT_LIMIT) throw new Error("文件在读取中增长，请重试");
      return {
        bytes: bytes.subarray(0, size),
        name: source.fileName ?? basename(path),
        mime: source.mimeType,
      };
    } finally {
      await file.close();
    }
  }
  let url = new URL(source.url);
  const timeout = AbortSignal.timeout(30_000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  for (let n = 0; n < 6; n++) {
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
      throw new Error("只支持 HTTP(S) URL；Cindy 媒体地址不能跨宿主使用");
    const response = await fetch(url, { redirect: "manual", signal: combined });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location) throw new Error("重定向没有目标地址");
      url = new URL(location, url);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("下载失败：HTTP " + response.status);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("下载没有正文");
    const parts: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.length;
        if (size > IMPORT_LIMIT) throw new Error("下载超过 64 MiB");
        parts.push(part.value);
      }
    } finally {
      await reader.cancel();
    }
    return {
      bytes: Buffer.concat(parts),
      name: source.fileName ?? basename(decodeURIComponent(url.pathname)),
      mime: source.mimeType ?? response.headers.get("content-type")?.split(";")[0],
    };
  }
  throw new Error("下载重定向次数过多");
}
const MIMES: Record<string, string> = {
  markdown: "text/markdown",
  html: "text/html",
  "text-file": "text/plain",
  image: "image/png",
  video: "video/mp4",
  audio: "audio/mpeg",
  model: "model/gltf-binary",
  file: "application/octet-stream",
};
export function importedMetadata(type: string, name: string | undefined, mime: string | undefined) {
  return assetInputSchema.parse({ kind: type, name: name || type, mime: mime || MIMES[type] });
}

export function needsWorkdir(input: unknown) {
  if (!input || typeof input !== "object" || !("nodes" in input) || !Array.isArray(input.nodes))
    return false;
  return input.nodes.some(
    (node) =>
      node &&
      typeof node === "object" &&
      (typeof node.path === "string" || node.source?.type === "file"),
  );
}
