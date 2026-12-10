export interface OpenCommand {
  id: string;
  canvasId: string;
}
interface Deps {
  /** Make the canvas the selected one and bring the workspace up. */
  show(canvasId: string): void;
  /** The canvas id the mounted board is ready for, if any. */
  ready(): string | undefined;
  ack(id: string, error?: string): Promise<unknown>;
  signal: AbortSignal;
  notReady: string;
  /** How long the board may take to mount before the command fails. */
  timeout?: number;
}

/**
 * Runs `open_canvas` commands exactly once each, however they arrive: the event stream and the
 * polling fallback can hand over the same command (the server returns everything unacknowledged),
 * so ids are remembered and the second delivery is dropped.
 */
export function createCommandRunner(deps: Deps) {
  const seen = new Set<string>();
  return async (command: OpenCommand) => {
    if (seen.has(command.id)) return;
    seen.add(command.id);
    let error: string | undefined;
    try {
      deps.show(command.canvasId);
      const until = performance.now() + (deps.timeout ?? 6000);
      while (!deps.signal.aborted && performance.now() < until) {
        if (deps.ready() === command.canvasId) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (deps.ready() !== command.canvasId) throw new Error(deps.notReady);
    } catch (cause) {
      error = String(cause);
    }
    if (!deps.signal.aborted) await deps.ack(command.id, error).catch(() => {});
  };
}
