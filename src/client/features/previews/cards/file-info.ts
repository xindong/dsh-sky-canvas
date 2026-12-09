// Adapted from Cindy sky-canvas protocol/file-info.ts (MIT).
/**
 * 默认文件卡片需要的信息：扩展名标签、文件大类、文件大小文字（纯函数，页面里用 Pixi 画）。
 * 所有没有专用解析的节点（压缩包、设计稿、3D 等）、素材加载中的节点、以及类型未注册的节点共用同一张卡片。
 */
export function extensionOf(name?: string): string {
  return /\.([a-z0-9]{1,8})(?:[?#].*)?$/i.exec(name ?? "")?.[1]?.toLowerCase() ?? "";
}
const extensionFromName = extensionOf;

export type FileCategory = "archive" | "model" | "design" | "code" | "data" | "font" | "generic";

const CATEGORY_OF: Record<string, FileCategory> = {};
const add = (category: FileCategory, list: string) => {
  for (const ext of list.split(" ")) CATEGORY_OF[ext] = category;
};
add("archive", "zip rar 7z tar gz tgz bz2 xz zst cab iso");
add("model", "glb gltf obj fbx stl usdz usd blend 3ds dae ply");
add("design", "fig sketch psd psb ai xd indd afdesign afphoto eps");
add(
  "code",
  "js jsx mjs cjs ts tsx py rs go java kt swift c cc cpp h hpp cs rb php sh bash zsh lua sql json yaml yml toml xml css scss less vue svelte",
);
add("data", "csv tsv parquet sqlite db ndjson jsonl");
add("font", "ttf otf woff woff2 ttc");

/** 标签最多显示的字符数，超出截断（带省略号） */
const LABEL_MAX = 4;

/** 文件名里的扩展名（小写）；不是字符串或没有扩展名返回空串 */
const ext = (name: unknown): string =>
  typeof name === "string" ? extensionFromName(name.trim()) : "";

/** MIME 类型的子类型 → 扩展名（文件名里取不到扩展名时用） */
const MIME_EXT: Record<string, string> = {
  zip: "ZIP",
  "x-zip-compressed": "ZIP",
  "vnd.rar": "RAR",
  "x-7z-compressed": "7Z",
  gzip: "GZ",
  "x-tar": "TAR",
  "gltf-binary": "GLB",
  "gltf+json": "GLTF",
  json: "JSON",
  xml: "XML",
  "octet-stream": "",
};

/** 标签文字：扩展名转大写；取不到用 MIME 类型；再取不到显示 FILE。超过 LABEL_MAX 个字符截断 */
export function extensionLabel(name: unknown, mime?: unknown, fallback = "FILE"): string {
  let label = ext(name).toUpperCase();
  if (!label && typeof mime === "string")
    label = MIME_EXT[mime.split("/")[1]?.toLowerCase() ?? ""] ?? "";
  if (!label) label = fallback;
  return label.length > LABEL_MAX ? `${label.slice(0, LABEL_MAX - 1)}…` : label;
}

export function categoryOf(name: unknown, mime?: unknown): FileCategory {
  const byExt = CATEGORY_OF[ext(name)];
  if (byExt) return byExt;
  const m = typeof mime === "string" ? mime.toLowerCase() : "";
  if (m.includes("zip") || m.includes("compressed") || m.includes("tar") || m.includes("rar"))
    return "archive";
  if (m.startsWith("model/")) return "model";
  if (m.startsWith("font/")) return "font";
  if (
    m.includes("json") ||
    m.includes("javascript") ||
    m.includes("typescript") ||
    m.includes("xml")
  )
    return "code";
  if (m.includes("csv") || m.includes("sqlite")) return "data";
  return "generic";
}

/** 字节数 → 「2.4 MB」；0、未知或非法返回空串 */
export function formatBytes(bytes: unknown): string {
  const n = typeof bytes === "number" && Number.isFinite(bytes) ? bytes : 0;
  if (n <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = n,
    i = 0;
  while (value >= 1000 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  const text =
    value >= 100 || i === 0 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, "");
  return `${text} ${units[i]}`;
}

export type FileCardInfo = { label: string; category: FileCategory; size: string };

/** 从节点数据得出卡片信息：名称取 props.name，其次节点 name；未注册类型没有名称时标签用类型名 */
export function fileCardInfo(node: {
  type?: string;
  name?: string;
  props?: Record<string, unknown>;
}): FileCardInfo {
  const name = node.props?.name || node.name;
  const mime = node.props?.mimeType;
  const registered = !!ext(name) || typeof mime === "string";
  const fallback = registered
    ? "FILE"
    : node.type && !["file", "unknown-node"].includes(node.type)
      ? node.type.toUpperCase()
      : "FILE";
  return {
    label: extensionLabel(name, mime, fallback),
    category: categoryOf(name, mime),
    size: formatBytes(node.props?.size),
  };
}
