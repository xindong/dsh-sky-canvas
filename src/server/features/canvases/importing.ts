/** Per-canvas count of Agent writes still reading sources, so panels can lock the board. */
export class ImportTracker {
  private readonly counts = new Map<string, number>();
  private readonly listeners = new Set<(canvasId: string, count: number) => void>();
  begin(canvasId: string) {
    this.set(canvasId, this.count(canvasId) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.set(canvasId, this.count(canvasId) - 1);
    };
  }
  count(canvasId: string) {
    return this.counts.get(canvasId) ?? 0;
  }
  /** Canvases with imports in flight; sent to a panel when it connects. */
  snapshot() {
    return Object.fromEntries(this.counts);
  }
  subscribe(listener: (canvasId: string, count: number) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  private set(canvasId: string, count: number) {
    if (count > 0) this.counts.set(canvasId, count);
    else this.counts.delete(canvasId);
    for (const listener of [...this.listeners]) listener(canvasId, Math.max(count, 0));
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
