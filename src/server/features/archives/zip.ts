import { strFromU8, unzipSync, zipSync } from "fflate";
import { archiveManifestSchema } from "../../../shared/schemas/archive.schema.js";
import { MAX_ASSET_BYTES } from "../../../shared/schemas/asset.schema.js";

export const MAX_ARCHIVE_BYTES = MAX_ASSET_BYTES;
const safePath = (name: string) =>
  !name.startsWith("/") &&
  !name.includes("\\") &&
  !name.split("/").some((part) => part === ".." || part === ".");
export function decodeArchive(bytes: Uint8Array) {
  if (bytes.byteLength > MAX_ARCHIVE_BYTES) throw new Error("archive_too_large");
  let expanded = 0,
    count = 0;
  const names = new Set<string>();
  const entries = unzipSync(bytes, {
    filter: (entry) => {
      expanded += entry.originalSize;
      if (
        ++count > 20_000 ||
        expanded > MAX_ARCHIVE_BYTES ||
        !safePath(entry.name) ||
        names.has(entry.name)
      )
        throw new Error("invalid_archive_entries");
      names.add(entry.name);
      return !entry.name.endsWith("/");
    },
  });
  const manifestNames = Object.keys(entries).filter(
    (name) => name === "canvas.json" || name.endsWith("/canvas.json"),
  );
  if (manifestNames.length !== 1) throw new Error("archive_manifest_required");
  const name = manifestNames[0];
  const manifest = archiveManifestSchema.parse(JSON.parse(strFromU8(entries[name])));
  const prefix = name.slice(0, -"canvas.json".length);
  const files = new Map<string, Uint8Array>();
  for (const [id, item] of Object.entries(manifest.assets)) {
    if (!safePath(item.file)) throw new Error("invalid_asset_path");
    const file = entries[prefix + item.file] ?? entries[item.file];
    if (!file) throw new Error(`archive_asset_missing: ${id}`);
    files.set(id, file);
  }
  return { manifest, files };
}
export function encodeArchive(entries: Record<string, Uint8Array>) {
  return zipSync(entries, { level: 0 });
}
export function archiveExtension(mime: string, kind: string) {
  const extensions: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "video/mp4": "mp4",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "model/gltf-binary": "glb",
    "application/pdf": "pdf",
    "text/html": "html",
    "text/markdown": "md",
    "text/plain": "txt",
  };
  return (
    extensions[mime] ??
    ({ markdown: "md", html: "html", "text-file": "txt" } as Record<string, string>)[kind] ??
    "bin"
  );
}
