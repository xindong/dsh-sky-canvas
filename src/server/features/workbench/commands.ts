import { randomUUID } from "node:crypto";

export interface OpenCommand {
  id: string;
  canvasId: string;
}
interface Client {
  sessionId?: string;
  canvasId?: string;
  expires: number;
  order: number;
  visible: boolean;
}
interface Pending {
  clientId: string;
  command: OpenCommand;
  finish: (error?: string) => void;
}
/** Only a live page viewing the calling session may receive an explicit open request. */
export class WorkbenchCommands {
  private clients = new Map<string, Client>();
  private pending = new Map<string, Pending>();
  private order = 0;
  constructor(private now = Date.now) {}
  poll(clientId: string, sessionId?: string, canvasId?: string, visible = true) {
    for (const [id, client] of this.clients)
      if (client.expires <= this.now()) this.clients.delete(id);
    if (!this.clients.has(clientId) && this.clients.size >= 128)
      throw new Error("Too many workbench clients");
    this.clients.set(clientId, {
      sessionId,
      canvasId,
      visible,
      expires: this.now() + 6000,
      order: ++this.order,
    });
    return [...this.pending.values()].filter((r) => r.clientId === clientId).map((r) => r.command);
  }
  target(sessionId?: string) {
    const entry = [...this.clients.entries()]
      .filter(([, c]) => c.expires > this.now() && c.sessionId === sessionId)
      .sort((a, b) => Number(b[1].visible) - Number(a[1].visible) || b[1].order - a[1].order)[0];
    if (!entry) throw new Error("请先在 DSH 页面打开当前会话，再调用 open_canvas");
    return { clientId: entry[0], canvasId: entry[1].canvasId };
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
