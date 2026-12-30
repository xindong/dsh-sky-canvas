// Source: Cindy sky-canvas/board/playback.ts (MIT), adapted to per-workbench services.
import type { PixiBoard } from "pixiboardjs";
import type { BoardNode } from "pixiboardjs/core";
import { publishAudioProgress } from "../cards/mediaRenderer.ts";
import {
  canPlayNode,
  effectiveMediaKind,
  type MediaNode,
  mediaNode,
  type PlaybackService,
  type PlaybackState,
  primaryAsset,
} from "./media-utils.ts";
import { createMediaPlaybackController, type MediaPlaybackController } from "./mediaPlayback.ts";
import { createPlaybackElement, destroyPlaybackElement } from "./playback-element.ts";
import { resetPlaybackTime } from "./playback-position.ts";

const IDLE: PlaybackState = { loading: false, playing: false, current: 0, duration: 0 };
const isNodeBusy = (node?: MediaNode) =>
  node?.type === "processing" &&
  ["running", "submitting"].includes(String(node.props.status ?? ""));

export class InlinePlayback {
  private active?: {
    nodeId: string;
    assetId: string;
    kind: string;
    controller: MediaPlaybackController;
    element?: HTMLMediaElement;
  };
  private listeners = new Set<() => void>();
  private raf?: number;
  private lastPersisted = 0;
  state: PlaybackState = IDLE;
  constructor(
    private board: PixiBoard,
    private overlay: HTMLElement,
    private forwardWheel: (event: WheelEvent) => void,
    private service: PlaybackService,
  ) {}
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  getState = () => this.state;
  private notify() {
    for (const fn of this.listeners) fn();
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
      const fraction = duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;
      publishAudioProgress(this.active.nodeId, { fraction, playing });
    }
    this.notify();
  }
  syncSelection(selected: BoardNode | undefined) {
    const node = selected ? mediaNode(this.board, selected.id) : undefined;
    const a = this.active;
    const same =
      a?.nodeId === node?.id &&
      a?.assetId === primaryAsset(node) &&
      a?.kind === effectiveMediaKind(node) &&
      !isNodeBusy(node);
    if (a && !same) this.stop();
    if (this.active) return;
    const playable = node && !isNodeBusy(node) && canPlayNode(node);
    this.state = playable
      ? {
          nodeId: node.id,
          loading: false,
          playing: false,
          current: Number(node.props.playbackTime ?? 0),
          duration: Number(node.props.duration ?? 0),
        }
      : IDLE;
    this.notify();
  }
  position() {
    const element = this.active?.element,
      node = mediaNode(this.board, this.active?.nodeId);
    if (!element) return;
    if (!node) return this.stop();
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
    if (!Number.isFinite(seconds) || seconds < 0) return;
    if (!force && Math.abs(seconds - this.lastPersisted) < delta) return;
    const node = mediaNode(this.board, nodeId);
    if (!node || !canPlayNode(node)) return;
    this.lastPersisted = seconds;
    this.board.transaction(
      "Playback position",
      () => this.board.nodes.update(nodeId, { props: { ...node.props, playbackTime: seconds } }),
      { origin: "ui", recordHistory: false },
    );
  }
  private captureFrame(el?: HTMLMediaElement) {
    const a = this.active;
    if (!a || !(el instanceof HTMLVideoElement) || el.seeking || el.readyState < 2) return;
    if (Math.abs(el.currentTime - a.controller.controls.currentTime()) > 0.05) return;
    void this.service.captureVideoFrame(a.assetId, el).catch(() => undefined);
  }
  private ensure(nodeId: string) {
    const node = mediaNode(this.board, nodeId),
      assetId = primaryAsset(node),
      kind = effectiveMediaKind(node);
    if (!node || !assetId || !kind || isNodeBusy(node) || !canPlayNode(node)) return;
    const a = this.active;
    if (a?.nodeId === nodeId && a.assetId === assetId && a.kind === kind) return a.controller;
    this.stop();
    this.lastPersisted = Number(node.props.playbackTime ?? 0);
    const controller: MediaPlaybackController = createMediaPlaybackController({
      durationFallback: Number(node.props.duration) || undefined,
      initialTime: Number(node.props.playbackTime) || 0,
      createElement: async () => {
        const url = await this.service.originalUrl(assetId);
        if (!url || this.active?.controller !== controller) return;
        const element = createPlaybackElement({
          video: kind === "video",
          url,
          controller,
          overlay: this.overlay,
          forwardWheel: this.forwardWheel,
          position: () => this.position(),
          current: (el) => this.active?.element === el,
          persist: (f, d) => this.persistTime(nodeId, controller.controls.currentTime(), f, d),
          capture: (el) => this.captureFrame(el),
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
    this.active = { nodeId, assetId, kind, controller };
    const tick = () => {
      this.emit();
      this.raf = globalThis.requestAnimationFrame?.(tick);
    };
    this.raf = globalThis.requestAnimationFrame?.(tick);
    return controller;
  }
  toggle(nodeId: string) {
    void this.ensure(nodeId)
      ?.controls.toggle()
      .catch(() => undefined)
      .finally(() => this.emit());
  }
  seek(nodeId: string, ratio: number) {
    const c = this.ensure(nodeId);
    void c?.controls
      .seek(ratio * c.controls.duration())
      .catch(() => undefined)
      .finally(() => this.emit());
  }
  stop() {
    if (this.raf !== undefined) globalThis.cancelAnimationFrame?.(this.raf);
    this.raf = undefined;
    const active = this.active;
    if (active?.element && !active.element.ended) {
      this.persistTime(active.nodeId, active.controller.controls.currentTime(), true);
      this.captureFrame(active.element);
    }
    this.active = undefined;
    active?.controller.destroy();
    if (active) publishAudioProgress(active.nodeId, undefined);
    this.state = IDLE;
    this.notify();
  }
  destroy() {
    this.stop();
    this.listeners.clear();
  }
}
