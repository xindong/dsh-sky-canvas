export const MEDIA_EVENTS = [
  "canplay",
  "durationchange",
  "ended",
  "loadedmetadata",
  "pause",
  "play",
  "seeked",
  "timeupdate",
] as const;

/** Register before load/seek, and settle pending waits on unload instead of leaving promises alive. */
export function mediaWaits() {
  const pending = new Set<() => void>();
  return {
    wait(element: HTMLMediaElement, eventName: string) {
      let cancel = () => {};
      const promise = new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          element.removeEventListener(eventName, done);
          element.removeEventListener("error", fail);
          pending.delete(cancel);
          clearTimeout(timer);
        };
        const done = () => {
          cleanup();
          resolve();
        };
        const fail = () => {
          cleanup();
          reject(new Error(element.error?.message || "媒体加载失败"));
        };
        cancel = () => {
          cleanup();
          reject(new DOMException("媒体已关闭", "AbortError"));
        };
        const timer = setTimeout(() => {
          cleanup();
          reject(new Error("媒体加载超时"));
        }, 30000);
        pending.add(cancel);
        element.addEventListener(eventName, done);
        element.addEventListener("error", fail);
      });
      return { promise, cancel: () => cancel() };
    },
    cancel() {
      for (const cancel of [...pending]) cancel();
    },
  };
}
