const URL = "/sky-canvas/api/events";
const listeners = new Set<() => void>();
let source: EventSource | undefined;

function open() {
  if (source || typeof EventSource === "undefined") return;
  const next = new EventSource(URL);
  // Fire on every (re)connect too: writes made while disconnected would otherwise be missed.
  next.addEventListener("ready", notify);
  next.addEventListener("changed", notify);
  source = next;
}

function notify() {
  for (const listener of [...listeners]) listener();
}

/** Server push of "data changed"; one shared stream, closed when the last listener leaves. */
export function subscribeChanges(listener: () => void) {
  listeners.add(listener);
  open();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      source?.close();
      source = undefined;
    }
  };
}
