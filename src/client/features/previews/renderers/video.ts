// Adapted from Cindy sky-canvas/packages/preview (MIT).
import type { PreviewRenderer } from "../index.ts";
import { checkSignal, encode, fitEdge, withTimeout } from "./canvas.ts";
import { renderVideoWithCodecs } from "./video-codecs.ts";

/** 视频封面：取第一张可显示的帧。<video> 按 Range 只读需要的部分，大文件也不会整读。 */
export const videoPoster: PreviewRenderer<ImageBitmap> = {
  id: "video-poster",
  revision: 2,
  runtime: "page",
  kinds: ["video"],
  async render(input) {
    const { url, maxEdge, signal } = input;
    checkSignal(signal);
    // Background host tabs can suspend HTMLMediaElement decoding entirely.
    if (typeof VideoDecoder !== "undefined") {
      try {
        return await renderVideoWithCodecs(input);
      } catch {
        checkSignal(signal);
      }
    }
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    try {
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          video.onloadeddata = () => resolve();
          video.onerror = () => reject(new Error(`视频无法解码（${video.error?.code ?? "未知"}）`));
          video.src = url;
        }),
        15000,
        "读取视频超时",
        signal,
      );
      // 很多视频第一帧是黑场，往后取一点；短视频取中间
      const target =
        Number.isFinite(video.duration) && video.duration > 0 ? Math.min(1, video.duration / 2) : 0;
      if (target > 0)
        await withTimeout(
          new Promise<void>((resolve) => {
            video.onseeked = () => resolve();
            video.currentTime = target;
          }),
          8000,
          "视频跳转超时",
          signal,
        );
      if (!video.videoWidth || !video.videoHeight) throw new Error("视频没有画面");
      checkSignal(signal);
      const size = fitEdge(video.videoWidth, video.videoHeight, maxEdge);
      const encoded = await encode(video, size.width, size.height, 0.9);
      if (signal?.aborted) {
        encoded.image.close();
        checkSignal(signal);
      }
      return {
        ...encoded,
        ...size,
        intrinsicWidth: video.videoWidth,
        intrinsicHeight: video.videoHeight,
        duration: Number.isFinite(video.duration) ? video.duration : undefined,
      };
    } finally {
      video.removeAttribute("src");
      video.load();
    }
  },
};
