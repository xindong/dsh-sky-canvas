import type { ServerEvent } from "../../shared/events.js";
import type { CanvasDatabase } from "../db/index.js";
import type { ImportTracker } from "../features/canvases/importing.js";
import { topicsOf } from "./topics.js";

const COALESCE_MS = 40;
/** `null` means the hub closed (database shut down): end the stream. */
type Listener = (event: ServerEvent | null) => void;

/**
 * Single producer of the event stream. It only translates what already happened (committed
 * writes, import counters) into events; it never decides or stores anything.
 */
export class EventHub {
  private readonly listeners = new Set<Listener>();
  private readonly off: Array<() => void>;
  private pending = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(
    private readonly database: CanvasDatabase,
    private readonly imports: ImportTracker,
  ) {
    this.off = [
      database.changes.subscribe((tables) => this.onWrite(tables)),
      imports.subscribe((canvasId, count) => this.emit({ type: "importing", canvasId, count })),
    ];
  }
  /** What a freshly connected panel needs besides pulling over REST. */
  ready(): ServerEvent {
    return { type: "ready", importing: this.imports.snapshot() };
  }
  get closed() {
    return this.database.changes.isClosed;
  }
  get streams() {
    return this.listeners.size;
  }
  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  dispose() {
    clearTimeout(this.timer);
    for (const off of this.off) off();
  }
  private onWrite(tables: ReadonlySet<string>) {
    if (this.database.changes.isClosed) {
      clearTimeout(this.timer);
      this.timer = undefined;
      for (const listener of [...this.listeners]) listener(null);
      return;
    }
    for (const table of tables) this.pending.add(table);
    if (this.timer) return;
    // Bursts (an Agent batch writes several tables) become one event per window.
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const topics = topicsOf(this.pending);
      this.pending = new Set();
      if (topics.length) this.emit({ type: "changed", topics });
    }, COALESCE_MS);
  }
  private emit(event: ServerEvent) {
    for (const listener of [...this.listeners]) listener(event);
  }
}
