// Source: Cindy sky-canvas/board/playback.ts (MIT), adapted to per-workbench services.
import type { PixiBoard } from "pixiboardjs";
import type { BoardNode } from "pixiboardjs/core";
import { publishAudioProgress } from "../cards/mediaRenderer.ts";
import {
  canPlayNode,
  effectiveMediaKind,
  mediaNode,
  type PlaybackService,
  type PlaybackState,
  primaryAsset,
} from "./media-utils.ts";
import { createMediaPlaybackController, type MediaPlaybackController } from "./mediaPlayback.ts";
import { createPlaybackElement, destroyPlaybackElement } from "./playback-element.ts";
import { resetPlaybackTime } from "./playback-position.ts";

export class InlinePlayback {
  private active?: {
    nodeId: string;
    assetId: string;
    controller: MediaPlaybackController;
    element?: HTMLMediaElement;
  };
  private listeners = new Set<() => void>();
  private raf?: number;
  private lastPersisted = 0;
  state: PlaybackState = { loading: false, playing: false, current: 0, duration: 0 };
  constructor(
    private board: PixiBoard,
    private overlay: HTMLElement,
    private forwardWheel: (event: WheelEvent) => void,
    private service: PlaybackService,
  ) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getState = () => this.state;
  private notify() {
    for (const listener of this.listeners) listener();
  }
  private emit() {
    const controls = this.active?.controller.controls;
    const node = mediaNode(this.board, this.active?.nodeId);
    this.state = {
      nodeId: this.active?.nodeId,
      loading: controls?.isLoading() ?? false,
      playing: controls?.isPlaying() ?? false,
      current: controls?.currentTime() ?? Number(node?.props.playbackTime ?? 0),
      duration: controls?.duration() ?? Number(node?.props.duration ?? 0),
    };
    if (this.active && effectiveMediaKind(node) === "audio") {
      const { current, duration, playing } = this.state;
      publishAudioProgress(this.active.nodeId, {
        fraction: duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0,
        playing,
      });
    }
    this.notify();
  }
  syncSelection(selected: BoardNode | undefined) {
    if (this.active && this.active.nodeId !== selected?.id) this.stop();
    if (this.active) return;
    const node = selected ? mediaNode(this.board, selected.id) : undefined;
    this.state =
      node && canPlayNode(node)
        ? {
            nodeId: node.id,
            loading: false,
            playing: false,
            current: Number(node.props.playbackTime ?? 0),
            duration: Number(node.props.duration ?? 0),
          }
        : { loading: false, playing: false, current: 0, duration: 0 };
    this.notify();
  }
  position() {
    const element = this.active?.element,
      node = mediaNode(this.board, this.active?.nodeId);
    if (!element) return;
    if (!node) {
      this.stop();
      return;
    }
    const scale = this.board.viewport.get().scale,
      top = this.board.viewport.toScreen({ x: node.x, y: node.y });
    Object.assign(element.style, {
      left: `${top.x}px`,
      top: `${top.y}px`,
      width: `${Math.max(1, node.width * scale)}px`,
      height: `${Math.max(1, node.height * scale)}px`,
      transform: `rotate(${node.rotation}rad)`,
    });
  }
  private persistTime(nodeId: string, seconds: number, force = false, delta = 0.2) {
    if (
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      (!force && Math.abs(seconds - this.lastPersisted) < delta)
    )
      return;
    const node = mediaNode(this.board, nodeId);
    if (!node || !canPlayNode(node)) return;
    this.lastPersisted = seconds;
    this.board.transaction(
      "Playback position",
      () => this.board.nodes.update(nodeId, { props: { ...node.props, playbackTime: seconds } }),
      { origin: "ui", recordHistory: false },
    );
  }
  private captureFrame(element?: HTMLMediaElement) {
    const active = this.active;
    if (
      !active ||
      !(element instanceof HTMLVideoElement) ||
      element.seeking ||
      element.readyState < 2
    )
      return;
    if (Math.abs(element.currentTime - active.controller.controls.currentTime()) > 0.05) return;
    void this.service.captureVideoFrame(active.assetId, element).catch(() => undefined);
  }
  private ensure(nodeId: string) {
    const node = mediaNode(this.board, nodeId),
      assetId = primaryAsset(node);
    if (!node || !assetId || !canPlayNode(node)) return;
    if (this.active?.nodeId === nodeId) return this.active.controller;
    this.stop();
    this.lastPersisted = Number(node.props.playbackTime ?? 0);
    const controller: MediaPlaybackController = createMediaPlaybackController({
      durationFallback: Number(node.props.duration) || undefined,
      initialTime: Number(node.props.playbackTime) || 0,
      createElement: async () => {
        const url = await this.service.originalUrl(assetId);
        if (!url || this.active?.controller !== controller) return;
        const element = createPlaybackElement({
          video: effectiveMediaKind(node) === "video",
          url,
          controller,
          overlay: this.overlay,
          forwardWheel: this.forwardWheel,
          position: () => this.position(),
          current: (element) => this.active?.element === element,
          persist: (force, delta) =>
            this.persistTime(nodeId, controller.controls.currentTime(), force, delta),
          capture: (element) => this.captureFrame(element),
          reset: () => {
            this.lastPersisted = 0;
            resetPlaybackTime(this.board, nodeId);
          },
        });
        this.active.element = element;
        this.position();
        return element;
      },
      destroyElement: destroyPlaybackElement,
    });
    controller.controls.subscribe(() => this.emit());
    this.active = { nodeId, assetId, controller };
    const tick = () => {
      this.emit();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
    return controller;
  }
  toggle(nodeId: string) {
    void this.ensure(nodeId)
      ?.controls.toggle()
      .catch(() => undefined)
      .finally(() => this.emit());
  }
  seek(nodeId: string, ratio: number) {
    const controller = this.ensure(nodeId);
    void controller?.controls
      .seek(ratio * controller.controls.duration())
      .catch(() => undefined)
      .finally(() => this.emit());
  }
  stop() {
    if (this.raf !== undefined) cancelAnimationFrame(this.raf);
    this.raf = undefined;
    const active = this.active;
    if (active?.element && !active.element.ended) {
      this.persistTime(active.nodeId, active.controller.controls.currentTime(), true);
      this.captureFrame(active.element);
    }
    this.active = undefined;
    active?.controller.destroy();
    if (active) publishAudioProgress(active.nodeId, undefined);
    this.state = { loading: false, playing: false, current: 0, duration: 0 };
    this.notify();
  }
  destroy() {
    this.stop();
    this.listeners.clear();
  }
}
