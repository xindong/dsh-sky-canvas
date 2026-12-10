import type { Buffer } from "node:buffer";
import { imageSize } from "image-size";

const BY_TYPE: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
};

/** What the bytes really are, when a browser can draw it; `undefined` for anything else. */
export function sniffImage(bytes: Buffer) {
  try {
    const size = imageSize(bytes);
    const mime = BY_TYPE[size.type ?? ""];
    if (!mime || !size.width || !size.height) return undefined;
    return { mime, width: size.width, height: size.height };
  } catch {
    return undefined;
  }
}
