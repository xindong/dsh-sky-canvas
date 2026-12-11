import type { MediaPlaybackController } from "./mediaPlayback.ts";

type Options = {
  video: boolean;
  url: string;
  controller: MediaPlaybackController;
  overlay: HTMLElement;
  forwardWheel(event: WheelEvent): void;
  position(): void;
  current(element: HTMLMediaElement): boolean;
  persist(force?: boolean, delta?: number): void;
  capture(element: HTMLMediaElement): void;
  reset(): void;
};
export function createPlaybackElement(options: Options) {
  const element = document.createElement(options.video ? "video" : "audio");
  element.preload = "metadata";
  element.src = options.url;
  Object.assign(element.style, {
    position: "absolute",
    pointerEvents: options.video ? "none" : "auto",
    borderRadius: "2px",
    background: "var(--dsw-alias-bg-layer-1)",
    objectFit: "contain",
    transformOrigin: "top left",
  });
  if (element instanceof HTMLVideoElement) {
    element.playsInline = true;
    element.style.visibility = "hidden";
  } else element.style.display = "none";
  const reveal = () => {
    if (!options.current(element) || element.seeking || element.readyState < 2) return;
    if (Math.abs(element.currentTime - options.controller.controls.currentTime()) > 0.05) return;
    element.style.visibility = "";
  };
  element.addEventListener("loadeddata", reveal);
  element.addEventListener("seeked", () => {
    if (!options.current(element)) return;
    reveal();
    options.persist();
    if (element.paused) options.capture(element);
  });
  element.addEventListener("pause", () => {
    if (!options.current(element) || element.ended) return;
    options.persist(true);
    options.capture(element);
  });
  element.addEventListener("ended", () => {
    if (options.current(element)) options.reset();
  });
  element.addEventListener("timeupdate", () => {
    reveal();
    if (options.current(element) && !element.paused) options.persist(false, 2);
  });
  element.addEventListener("wheel", options.forwardWheel as EventListener, { passive: false });
  element.addEventListener("pointerdown", (event) => event.stopPropagation());
  options.overlay.appendChild(element);
  return element;
}
export function destroyPlaybackElement(element: HTMLMediaElement) {
  element.pause();
  element.removeAttribute("src");
  element.load();
  element.remove();
}
