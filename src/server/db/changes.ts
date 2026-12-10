/** Tables touched by a committed transaction. The database knows tables, not product topics. */
export class ChangeBus {
  private readonly listeners = new Set<(tables: ReadonlySet<string>) => void>();
  private closed = false;
  subscribe(listener: (tables: ReadonlySet<string>) => void) {
    if (this.closed) return () => {};
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit(tables: ReadonlySet<string>) {
    for (const listener of [...this.listeners]) listener(tables);
  }
  /** Ends every subscriber's stream; later subscriptions are inert. */
  close() {
    this.closed = true;
    for (const listener of [...this.listeners]) listener(new Set());
    this.listeners.clear();
  }
  get isClosed() {
    return this.closed;
  }
}
