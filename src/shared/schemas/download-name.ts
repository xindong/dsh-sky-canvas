const extensions: Record<string, string> = {
  "application/pdf": "pdf",
  "application/zip": "zip",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/webm": "weba",
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/svg+xml": "svg",
  "image/webp": "webp",
  "model/gltf-binary": "glb",
  "text/markdown": "md",
  "text/plain": "txt",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

/** A safe file name that the operating system can open: the media type supplies a missing suffix. */
export function downloadName(name: string, mime: string) {
  const clean =
    name
      .replace(/[\p{Cc}/\\:*?"<>|]+/gu, " ")
      .trim()
      .slice(0, 120) || "file";
  const extension = extensions[mime.split(";")[0].trim().toLowerCase()];
  // "Seedream 5.5" ends in digits, which is a version rather than a suffix.
  if (!extension || /\.(?=[a-z0-9]*[a-z])[a-z0-9]{1,8}$/i.test(clean)) return clean;
  return clean + "." + extension;
}
