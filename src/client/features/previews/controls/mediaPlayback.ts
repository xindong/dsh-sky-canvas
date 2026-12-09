// Adapted from Cindy sky-canvas/board/mediaPlayback.ts (MIT).
import { MEDIA_EVENTS, mediaWaits } from "./media-events.ts";

export type MediaPlayback = {
  isLoading(): boolean;
  isPlaying(): boolean;
  duration(): number;
  currentTime(): number;
  toggle(): Promise<void>;
  seek(seconds: number): Promise<void>;
  subscribe(listener: () => void): () => void;
};
export type MediaPlaybackController = { controls: MediaPlayback; destroy(): void };
type Options = {
  createElement(): Promise<HTMLMediaElement | undefined>;
  destroyElement(element: HTMLMediaElement): void;
  durationFallback?: number;
  initialTime?: number;
};

export function createMediaPlaybackController(options: Options): MediaPlaybackController {
  const listeners = new Set<() => void>(),
    waits = mediaWaits();
  let element: HTMLMediaElement | undefined;
  let loading: Promise<HTMLMediaElement | undefined> | undefined,
    seeking: Promise<void> | undefined;
  let targetTime: number | undefined = Math.max(0, options.initialTime ?? 0);
  let requestedPlaying = false,
    destroyed = false;
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const onMediaEvent = (event: Event) => {
    if (event.type === "ended") {
      requestedPlaying = false;
      targetTime = undefined;
    }
    notify();
  };
  const releaseElement = () => {
    waits.cancel();
    if (!element) return;
    const previous = element;
    element = undefined;
    for (const eventName of MEDIA_EVENTS) previous.removeEventListener(eventName, onMediaEvent);
    options.destroyElement(previous);
  };
  const ensureElement = async () => {
    if (destroyed) return;
    if (loading) return loading;
    if (element) return element;
    loading = (async () => {
      const next = await options.createElement();
      if (!next) return;
      if (destroyed) {
        options.destroyElement(next);
        return;
      }
      element = next;
      for (const eventName of MEDIA_EVENTS) next.addEventListener(eventName, onMediaEvent);
      if (next.readyState < 1) {
        const ready = waits.wait(next, "loadedmetadata");
        next.load();
        await ready.promise;
      }
      return destroyed ? undefined : next;
    })()
      .catch((error) => {
        releaseElement();
        throw error;
      })
      .finally(() => {
        loading = undefined;
        notify();
      });
    notify();
    return loading;
  };
  const applyTarget = async () => {
    if (seeking) return seeking;
    seeking = Promise.resolve()
      .then(async () => {
        const next = await ensureElement();
        if (!next) return;
        while (!destroyed && targetTime !== undefined) {
          const max =
            Number.isFinite(next.duration) && next.duration > 0
              ? Math.max(0, next.duration - 0.05)
              : targetTime;
          const seconds = Math.min(targetTime, max);
          targetTime = seconds;
          if (next.currentTime !== seconds || next.seeking) {
            const settled = waits.wait(next, "seeked");
            try {
              next.currentTime = seconds;
            } catch (error) {
              settled.cancel();
              await settled.promise.catch(() => {});
              throw error;
            }
            await settled.promise;
          }
          if (targetTime === seconds) targetTime = undefined;
        }
      })
      .catch((error) => {
        releaseElement();
        throw error;
      })
      .finally(() => {
        seeking = undefined;
        notify();
      });
    return seeking;
  };
  const controls: MediaPlayback = {
    isLoading: () => Boolean(loading),
    isPlaying: () => Boolean(element && !element.paused && !element.ended),
    duration: () =>
      element && Number.isFinite(element.duration) && element.duration > 0
        ? element.duration
        : (options.durationFallback ?? 0),
    currentTime: () => targetTime ?? (element?.ended ? 0 : (element?.currentTime ?? 0)),
    toggle: async () => {
      if (destroyed) return;
      if (requestedPlaying || controls.isPlaying()) {
        requestedPlaying = false;
        element?.pause();
        notify();
        return;
      }
      requestedPlaying = true;
      notify();
      try {
        do {
          await applyTarget();
        } while (!destroyed && element && (seeking || targetTime !== undefined));
        if (destroyed || !element || !requestedPlaying) {
          requestedPlaying = false;
          return;
        }
        if (element.ended) {
          targetTime = 0;
          await applyTarget();
        }
        if (destroyed || !requestedPlaying) return;
        await element.play();
        if (!requestedPlaying || destroyed) element?.pause();
      } catch (error) {
        requestedPlaying = false;
        throw error;
      } finally {
        notify();
      }
    },
    seek: async (seconds) => {
      if (destroyed || !Number.isFinite(seconds)) return;
      const duration = controls.duration();
      targetTime = Math.max(0, duration > 0 ? Math.min(seconds, duration) : seconds);
      notify();
      await applyTarget();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    controls,
    destroy: () => {
      destroyed = true;
      requestedPlaying = false;
      releaseElement();
      listeners.clear();
    },
  };
}
