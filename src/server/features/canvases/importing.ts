import { Hono } from "hono";

/** Per-canvas count of Agent writes that are still reading sources, so panels can lock the board. */
export class ImportTracker {
  private readonly counts = new Map<string, number>();
  begin(canvasId: string) {
    this.counts.set(canvasId, this.count(canvasId) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.count(canvasId) - 1;
      if (next > 0) this.counts.set(canvasId, next);
      else this.counts.delete(canvasId);
    };
  }
  count(canvasId: string) {
    return this.counts.get(canvasId) ?? 0;
  }
}

/** True when a write batch has to read outside bytes (files, URLs, binary content). */
export function hasImportSources(input: unknown) {
  const nodes = (input as { nodes?: unknown } | null)?.nodes;
  return (
    Array.isArray(nodes) &&
    nodes.some((node) => {
      if (!node || typeof node !== "object") return false;
      const item = node as Record<string, unknown>;
      return (
        Boolean(item.source) ||
        typeof item.path === "string" ||
        (typeof item.content === "string" && item.type !== "text")
      );
    })
  );
}

export function createImportingRoutes(imports: ImportTracker) {
  return new Hono().get("/canvases/:id/importing", (c) =>
    c.json({ count: imports.count(c.req.param("id")) }),
  );
}
