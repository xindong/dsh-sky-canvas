import { randomUUID } from "node:crypto";

export interface OpenCommand {
  id: string;
  canvasId: string;
}
type Push = (command: OpenCommand) => void;
interface Client {
  sessionId?: string;
  canvasId?: string;
  /** Lease for pages that only poll; a page with an open event stream is online without one. */
  expires: number;
  order: number;
  visible: boolean;
  /** Open event streams of this page (a reconnect can briefly overlap the old one). */
  streams: Set<Push>;
}
interface Pending {
  clientId: string;
  command: OpenCommand;
  finish: (error?: string) => void;
}
const MAX_CLIENTS = 128;
const LEASE_MS = 6000;
/**
 * Only a live page viewing the calling session may receive an explicit open request.
 * A page is live while its event stream is open, or (stream down) while it keeps polling.
 * Commands are delivered over the stream when there is one and are always also returned by
 * `poll`, so a stream that silently buffers cannot lose one; the page de-duplicates by id.
 */
export class WorkbenchCommands {
  private clients = new Map<string, Client>();
  private pending = new Map<string, Pending>();
  private order = 0;
  constructor(private now = Date.now) {}
  private entry(clientId: string) {
    for (const [id, client] of this.clients)
      if (client.streams.size === 0 && client.expires <= this.now()) this.clients.delete(id);
    let client = this.clients.get(clientId);
    if (!client) {
      if (this.clients.size >= MAX_CLIENTS) throw new Error("Too many workbench clients");
      client = { visible: true, expires: 0, order: 0, streams: new Set() };
      this.clients.set(clientId, client);
    }
    return client;
  }
  /**
   * Where the page is and whether it is looking. Only polling renews the lease: a page with an
   * open stream is online for exactly as long as the stream is, so reporting must not keep it
   * "alive" for a few seconds after the stream ends.
   */
  report(clientId: string, sessionId?: string, canvasId?: string, visible = true, lease = false) {
    const client = this.entry(clientId);
    Object.assign(client, { sessionId, canvasId, visible });
    if (lease) client.expires = this.now() + LEASE_MS;
    client.order = ++this.order;
  }
  /** Polling fallback: report, then hand over whatever is still waiting for an ack. */
  poll(clientId: string, sessionId?: string, canvasId?: string, visible = true) {
    this.report(clientId, sessionId, canvasId, visible, true);
    return this.waiting(clientId);
  }
  canAttach(clientId: string) {
    return this.clients.has(clientId) || this.clients.size < MAX_CLIENTS;
  }
  /** An event stream opened for this page: it is online until the stream ends. */
  attach(clientId: string, push: Push) {
    const client = this.entry(clientId);
    client.streams.add(push);
    return () => void client.streams.delete(push);
  }
  /** Resend everything unacknowledged to a freshly opened stream, which may have missed it. */
  replay(clientId: string, push: Push) {
    for (const command of this.waiting(clientId)) push(command);
  }
  private deliver(clientId: string, command: OpenCommand) {
    for (const push of this.clients.get(clientId)?.streams ?? []) push(command);
  }
  private waiting(clientId: string) {
    return [...this.pending.values()].filter((r) => r.clientId === clientId).map((r) => r.command);
  }
  target(sessionId?: string) {
    const entry = [...this.clients.entries()]
      .filter(
        ([, c]) => (c.streams.size > 0 || c.expires > this.now()) && c.sessionId === sessionId,
      )
      .sort((a, b) => Number(b[1].visible) - Number(a[1].visible) || b[1].order - a[1].order)[0];
    if (!entry) throw new Error("请先在 DSH 页面打开当前会话，再调用 open_canvas");
    return { clientId: entry[0], canvasId: entry[1].canvasId };
  }
  /** The session of the page most recently viewing a canvas. */
  sessionViewing(canvasId: string) {
    return [...this.clients.values()]
      .filter((c) => c.canvasId === canvasId && c.sessionId)
      .sort((a, b) => Number(b.visible) - Number(a.visible) || b.order - a.order)[0]?.sessionId;
  }
  open(clientId: string, canvasId: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const command = { id: randomUUID(), canvasId };
    return new Promise<void>((resolve, reject) => {
      const finish = (error?: string) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        this.pending.delete(command.id);
        if (error) reject(new Error(error));
        else resolve();
      };
      const abort = () => finish("打开画布已取消");
      const timer = setTimeout(() => finish("页面未确认打开画布，请检查 DSH 页面连接后重试"), 8000);
      this.pending.set(command.id, { clientId, command, finish });
      this.deliver(clientId, command);
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
  dispose() {
    for (const item of this.pending.values()) item.finish("插件已卸载，请重试");
    this.clients.clear();
  }
  acknowledge(clientId: string, id: string, error?: string) {
    const item = this.pending.get(id);
    if (!item || item.clientId !== clientId) return false;
    item.finish(error);
    return true;
  }
}
