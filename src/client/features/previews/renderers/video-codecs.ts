// Uses the unmodified Mediabunny 1.66.5 library (MPL-2.0), Vanilagy and contributors.
import type { VideoSample } from "mediabunny";
import type { PreviewInput, PreviewOutput } from "../index.ts";
import { checkSignal, encode, fitEdge, withTimeout } from "./canvas.ts";

/** Decode a poster without HTMLMediaElement/rAF, which can stall in hidden DSH tabs. */
export async function renderVideoWithCodecs(
  input: PreviewInput,
): Promise<PreviewOutput<ImageBitmap>> {
  const { url, maxEdge, signal } = input;
  checkSignal(signal);
  if (typeof VideoDecoder === "undefined")
    throw new Error("当前浏览器不支持 VideoDecoder 视频预览");
  const { ALL_FORMATS, Input, UrlSource, VideoSampleSink } = await import("mediabunny");
  checkSignal(signal);
  const media = new Input({
    formats: ALL_FORMATS,
    source: new UrlSource(url, {
      requestInit: { credentials: "same-origin" },
      getRetryDelay: () => null,
      maxCacheSize: 32 * 1024 * 1024,
      handleUnhandledError: () => undefined,
    }),
  });
  let sample: VideoSample | null = null;
  let finished = false;
  const ensureActive = () => {
    checkSignal(signal);
    if (finished || media.disposed) throw new Error("视频预览已取消或超时");
  };
  const releaseSample = () => {
    sample?.close();
    sample = null;
  };
  const abort = () => media.dispose();
  signal?.addEventListener("abort", abort, { once: true });
  const render = async (): Promise<PreviewOutput<ImageBitmap>> => {
    try {
      const track = await media.getPrimaryVideoTrack();
      ensureActive();
      if (!track) throw new Error("文件没有视频轨道");
      const duration = await track.computeDuration({ skipLiveWait: true });
      ensureActive();
      const target = Number.isFinite(duration) && duration > 0 ? Math.min(1, duration / 2) : 0;
      const sink = new VideoSampleSink(track, {
        hardwareAcceleration: "prefer-software",
        optimizeForLatency: true,
      });
      sample = await sink.getSample(target, { skipLiveWait: true });
      ensureActive();
      if (!sample)
        sample = await sink.getSample(await track.getFirstTimestamp(), { skipLiveWait: true });
      ensureActive();
      if (!sample) throw new Error("视频没有可解码画面");
      const intrinsicWidth = sample.displayWidth,
        intrinsicHeight = sample.displayHeight;
      if (intrinsicWidth <= 0 || intrinsicHeight <= 0) throw new Error("视频画面尺寸无效");
      const size = fitEdge(intrinsicWidth, intrinsicHeight, maxEdge);
      const canvas = new OffscreenCanvas(size.width, size.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法创建视频预览画布");
      sample.drawWithFit(context, { fit: "contain" });
      sample.close();
      sample = null;
      const encoded = await encode(canvas, size.width, size.height, 0.9);
      try {
        ensureActive();
      } catch (error) {
        encoded.image.close();
        throw error;
      }
      return {
        ...encoded,
        ...size,
        intrinsicWidth,
        intrinsicHeight,
        ...(Number.isFinite(duration) && duration > 0 ? { duration } : {}),
      };
    } finally {
      releaseSample();
    }
  };
  try {
    return await withTimeout(render(), 25_000, "VideoDecoder 视频出图超时", signal);
  } finally {
    finished = true;
    signal?.removeEventListener("abort", abort);
    releaseSample();
    media.dispose();
  }
}
