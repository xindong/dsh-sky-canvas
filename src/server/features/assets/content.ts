import { downloadName } from "../../../shared/schemas/download-name.js";

// Browsers prefer this name over the URL, so saved files are never a bare identifier.
function disposition(name: string) {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  );
  return `inline; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** Native audio/video seeking requires byte ranges; document sources remain sandboxed. */
export function assetContent(
  bytes: Uint8Array,
  mime: string,
  range: string | undefined,
  name?: string,
) {
  const headers: Record<string, string> = {
    ...(name ? { "Content-Disposition": disposition(downloadName(name, mime)) } : {}),
    "Content-Type": mime,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
    "Accept-Ranges": "bytes",
    "Content-Security-Policy":
      "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
  };
  if (!range)
    return new Response(new Uint8Array(bytes), {
      headers: { ...headers, "Content-Length": String(bytes.length) },
    });
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const invalid = () =>
    new Response(null, {
      status: 416,
      headers: { ...headers, "Content-Range": "bytes */" + bytes.length },
    });
  if (!match || (!match[1] && !match[2]) || !bytes.length) return invalid();
  const start = match[1] ? Number(match[1]) : Math.max(0, bytes.length - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(bytes.length - 1, Number(match[2])) : bytes.length - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start > end ||
    start >= bytes.length
  )
    return invalid();
  const chunk = bytes.subarray(start, end + 1);
  return new Response(new Uint8Array(chunk), {
    status: 206,
    headers: {
      ...headers,
      "Content-Length": String(chunk.length),
      "Content-Range": "bytes " + start + "-" + end + "/" + bytes.length,
    },
  });
}
