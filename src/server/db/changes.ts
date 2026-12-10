/** Fan-out of "something was written" so open panels reconcile immediately instead of polling. */
export class ChangeBus {
  private readonly listeners = new Set<() => void>();
  private closed = false;
  subscribe(listener: () => void) {
    if (this.closed) return () => {};
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit() {
    for (const listener of [...this.listeners]) listener();
  }
  /** Ends every stream; later subscriptions are inert. */
  close() {
    this.closed = true;
    this.emit();
    this.listeners.clear();
  }
  get isClosed() {
    return this.closed;
  }
}
