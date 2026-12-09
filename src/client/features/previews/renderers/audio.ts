// Adapted from Cindy sky-canvas/packages/preview (MIT).
import type { PreviewRenderer } from "../index.ts";
import { checkSignal, encode } from "./canvas.ts";

/**
 * 音频波形（参考 SDK 演示页 audioWaveform）：解码真实采样，每段取峰值画成对称竖条。
 * 画成透明底的白色波形，画布上再按主题色着色——换主题时波形颜色跟着变，不用重新生成。
 */
const BARS = 72;
const WIDTH = 1280,
  HEIGHT = 320;

export const audioWaveform: PreviewRenderer<ImageBitmap> = {
  id: "audio-wave",
  revision: 3, // r3：竖条顶满图片高度、更粗（节点里波形贴边显示），旧波形自动重新生成
  runtime: "page",
  kinds: ["audio"],
  async render({ url, signal }) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`读取音频失败（HTTP ${response.status}）`);
    const data = await response.arrayBuffer();
    let peaks: number[] = [];
    let duration: number | undefined;
    try {
      // 只为解码，不发声：离线上下文不会占用音频设备
      const context = new OfflineAudioContext(1, 1, 44100);
      const decoded = await context.decodeAudioData(data);
      duration =
        Number.isFinite(decoded.duration) && decoded.duration > 0 ? decoded.duration : undefined;
      const samples = decoded.getChannelData(0);
      const bucket = Math.max(1, Math.floor(samples.length / BARS));
      for (let i = 0; i < BARS; i++) {
        let peak = 0;
        for (let j = i * bucket, end = Math.min(samples.length, j + bucket); j < end; j += 4)
          peak = Math.max(peak, Math.abs(samples[j]));
        peaks.push(peak);
      }
      const max = Math.max(...peaks, 0.001);
      peaks = peaks.map((p) => p / max); // 归一化：轻声的录音也看得出起伏
    } catch {
      peaks = []; // 解码不了也给一条基线
    }
    checkSignal(signal);
    const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 2D 画布");
    ctx.fillStyle = "#ffffff";
    const mid = HEIGHT / 2;
    if (!peaks.length) ctx.fillRect(0, mid - 2, WIDTH, 4);
    else {
      const step = WIDTH / peaks.length,
        bar = Math.max(2, step * 0.64);
      peaks.forEach((peak, i) => {
        const h = Math.max(8, peak * HEIGHT);
        const x = i * step + (step - bar) / 2;
        ctx.beginPath();
        ctx.roundRect(x, mid - h / 2, bar, h, bar / 2);
        ctx.fill();
      });
    }
    const encoded = await encode(canvas, WIDTH, HEIGHT);
    if (signal?.aborted) {
      encoded.image.close();
      checkSignal(signal);
    }
    return { ...encoded, width: WIDTH, height: HEIGHT, ...(duration ? { duration } : {}) };
  },
};
