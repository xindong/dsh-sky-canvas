import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-host-webserver";

/** Fixed allowlist roots, owner-only. No arbitrary filesystem route. */
export function installPreviewStatic(ctx: Context) {
  return ["static", "pdfjs"].map((kind) =>
    ctx.webServer.register({
      kind: "prefix",
      path: "/sky-canvas/" + kind,
      auth: "required",
      handler: async (req, res, peer) => {
        if (peer?.principal.kind !== "owner") {
          res.writeHead(403);
          res.end();
          return;
        }
        let path: string;
        try {
          path = decodeURIComponent(new URL(req.url ?? "/", "http://local").pathname).slice(
            ("/sky-canvas/" + kind + "/").length,
          );
        } catch {
          res.writeHead(400);
          res.end();
          return;
        }
        const allowed =
          kind === "static"
            ? /^(pdf\.mjs|pdf\.worker\.min\.mjs|image\.worker\.js)$/
            : /^(cmaps|standard_fonts)\/[a-zA-Z0-9_.-]+$/;
        if (!allowed.test(path) || path.includes("..")) {
          res.writeHead(404);
          res.end();
          return;
        }
        try {
          const bytes = await readFile(
            new URL(
              "../preview-static/" + (kind === "pdfjs" ? "pdfjs/" : "") + path,
              import.meta.url,
            ),
          );
          const mime = [".js", ".mjs"].includes(extname(path))
            ? "text/javascript"
            : "application/octet-stream";
          res.writeHead(200, {
            "Content-Type": mime,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=3600",
          });
          res.end(req.method === "HEAD" ? undefined : bytes);
        } catch {
          res.writeHead(404);
          res.end();
        }
      },
    }),
  );
}
