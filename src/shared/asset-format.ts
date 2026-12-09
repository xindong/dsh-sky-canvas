// Format recognition from Cindy sky-canvas protocol/assets (MIT).
export const extensionOf = (name = "") => /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase() ?? "";
const mimeByExt: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4v: "video/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
  obj: "model/obj",
  fbx: "model/x-fbx",
  stl: "model/stl",
  ply: "model/x-ply",
  dae: "model/vnd.collada+xml",
  "3mf": "model/3mf",
  "3ds": "model/x-3ds",
  html: "text/html",
  htm: "text/html",
  md: "text/markdown",
  markdown: "text/markdown",
  txt: "text/plain",
  json: "application/json",
  pdf: "application/pdf",
};
export function fileFormat(name: string, supplied = "") {
  const ext = extensionOf(name);
  const model = ["glb", "gltf", "obj", "fbx", "stl", "ply", "dae", "3mf", "3ds"].includes(ext);
  const mime = model
    ? mimeByExt[ext]
    : supplied && supplied !== "application/octet-stream"
      ? supplied.split(";")[0]
      : (mimeByExt[ext] ?? "application/octet-stream");
  const kind =
    model || mime.startsWith("model/")
      ? "model"
      : mime.startsWith("image/")
        ? "image"
        : mime.startsWith("video/")
          ? "video"
          : mime.startsWith("audio/")
            ? "audio"
            : mime === "text/html"
              ? "html"
              : mime === "text/markdown"
                ? "markdown"
                : mime.startsWith("text/") || mime === "application/json"
                  ? "text-file"
                  : "file";
  return { kind, mime } as const;
}
