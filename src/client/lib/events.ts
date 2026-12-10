import {
  CLIENT_PARAM,
  EVENTS_PATH,
  type ServerEvent,
  serverEventSchema,
} from "../../shared/events.ts";

/** live = `ready` received and the stream is breathing; down = degrade to polling. */
export type EventsStatus = "connecting" | "live" | "down";
export type ClientEvent = ServerEvent | { type: "status"; status: EventsStatus };
type Listener = (event: ClientEvent) => void;

export interface SourceLike {
  addEventListener(type: string, listener: (event: { data?: string }) => void): void;
  close(): void;
}
export interface EventsDeps {
  open(url: string): SourceLike | undefined;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}
export const TIMING = { connect: 8_000, silence: 45_000, retryMin: 1_000, retryMax: 30_000 };
const NAMES = ["ready", "changed", "importing", "command", "ping"] as const;
/** Names this page to the server for the life of the page: its stream is its presence. */
export const PAGE_ID = pageId();
function pageId() {
  // No Web Crypto in some embedded/test runtimes: any v4-shaped id works for naming a page.
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );
}

/**
 * The panel's end of the event stream (contract: docs/events.md). One shared connection,
 * closed with the last listener. It owns liveness: no `ready` soon after connecting, or silence
 * longer than the server's heartbeat allows, means "down" (a buffering proxy looks exactly like
 * that), and consumers fall back to polling until the stream is live again.
 */
export class EventsClient {
  private readonly listeners = new Set<Listener>();
  private source: SourceLike | undefined;
  private state: EventsStatus = "down";
  private watchdog: unknown;
  private retryTimer: unknown;
  private failures = 0;
  constructor(private readonly deps: EventsDeps = browserDeps) {}
  get status() {
    return this.state;
  }
  subscribe(listener: Listener) {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.connect();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.disconnect();
    };
  }
  private connect() {
    this.deps.clearTimeout(this.retryTimer);
    const source = this.deps.open(`${EVENTS_PATH}?${CLIENT_PARAM}=${PAGE_ID}`);
    if (!source) return this.setStatus("down"); // no EventSource here (tests, old webview): poll only
    this.source = source;
    this.setStatus("connecting");
    for (const name of NAMES) source.addEventListener(name, (event) => this.receive(source, event));
    source.addEventListener("error", () => this.fail(source));
    this.arm(TIMING.connect, source);
  }
  private receive(source: SourceLike, raw: { data?: string }) {
    if (source !== this.source) return;
    let event: ServerEvent;
    try {
      const parsed = serverEventSchema.safeParse(JSON.parse(raw.data ?? ""));
      if (!parsed.success) return;
      event = parsed.data;
    } catch {
      return;
    }
    this.arm(TIMING.silence, source);
    if (event.type === "ready") {
      this.failures = 0;
      this.setStatus("live");
    }
    if (event.type !== "ping") this.emit(event);
  }
  private arm(ms: number, source: SourceLike) {
    this.deps.clearTimeout(this.watchdog);
    this.watchdog = this.deps.setTimeout(() => this.fail(source), ms);
  }
  private fail(source: SourceLike) {
    if (source !== this.source) return;
    this.teardown();
    this.setStatus("down");
    if (this.listeners.size === 0) return;
    const delay = Math.min(TIMING.retryMin * 2 ** this.failures++, TIMING.retryMax);
    this.retryTimer = this.deps.setTimeout(() => this.connect(), delay);
  }
  private disconnect() {
    this.teardown();
    this.deps.clearTimeout(this.retryTimer);
    this.failures = 0;
    this.state = "down";
  }
  private teardown() {
    this.deps.clearTimeout(this.watchdog);
    this.source?.close();
    this.source = undefined;
  }
  private setStatus(status: EventsStatus) {
    if (status === this.state) return;
    this.state = status;
    this.emit({ type: "status", status });
  }
  private emit(event: ClientEvent) {
    for (const listener of [...this.listeners]) listener(event);
  }
}

const browserDeps: EventsDeps = {
  open: (url) => (typeof EventSource === "undefined" ? undefined : new EventSource(url)),
  setTimeout: (run, ms) => globalThis.setTimeout(run, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as number),
};

export const events = new EventsClient();
export const eventsStatus = () => events.status;
