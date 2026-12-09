// Adapted from Cindy sky-canvas board/audioCard.ts (MIT).
import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { CardTheme } from "./theme.ts";

/**
 * 音频节点：直角卡片 + 贴边波形（无边框、无按钮、无时间）。
 *
 *   ┌───────────────────────────────────────────┐
 *   │▁▃▅▇▅▃▁▃▅▇█▇▅▃▁▂▃▅▃▂▁▃▅▇▅▃▁▃▅▇▅▃▁▂▃▅▇▅▃▂▁│
 *   └───────────────────────────────────────────┘
 *
 * - 背景：主题色按 9% 混入表面色；未播放竖条：主题色按 28% 混入表面色；已播放：主题色实色；
 * - 波形铺满整个节点（预览服务生成的白色透明底图片，最高一条顶满图片高度），这里按主题色着色；
 * - 播放中 / 暂停在中途时显示一条主题色位置线；
 * - 卡片只负责显示，不响应点击（点击和普通节点一样只做选中 / 拖动）；播放控制统一在选中操作栏。
 * 尺寸随节点缩放（世界坐标）。
 */
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** 两个 0xRRGGBB 颜色按比例混合（amount = a 所占比例），相当于 CSS color-mix */
export function mixColor(a: number, b: number, amount: number): number {
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const mix = (s: number) => Math.round(ch(a, s) * amount + ch(b, s) * (1 - amount));
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
}

export class AudioCard {
  readonly root = new Container();
  private card = new Graphics();
  private base = new Sprite();
  private played = new Sprite();
  private playedMask = new Graphics();
  private playhead = new Graphics();
  private baseline = new Graphics();

  constructor(private theme: CardTheme) {
    this.played.mask = this.playedMask;
    this.root.addChild(
      this.card,
      this.baseline,
      this.base,
      this.played,
      this.playedMask,
      this.playhead,
    );
  }

  layout(input: {
    width: number;
    height: number;
    texture?: Texture;
    duration: number;
    position: number;
    playing: boolean;
    live: boolean;
  }) {
    const { width, height, texture, duration, live } = input;
    const surface = this.theme.color("--sky-surface", 0xffffff);
    const accent = this.theme.color("--sky-select", 0x262626);
    const muted = mixColor(accent, surface, 0.28);
    const fraction = duration > 0 ? clamp(input.position / duration, 0, 1) : 0;

    this.card
      .clear()
      .rect(0, 0, width, height)
      .fill(mixColor(accent, surface, 0.09));

    const hasWave = !!texture;
    for (const sprite of [this.base, this.played]) {
      sprite.visible = hasWave;
      if (texture) sprite.texture = texture;
      sprite.x = 0;
      sprite.y = 0;
      sprite.width = width;
      sprite.height = height;
    }
    this.base.tint = muted;
    this.played.tint = accent;
    this.playedMask
      .clear()
      .rect(0, 0, width * fraction, height)
      .fill(0xffffff);
    // 波形还没出来：一条淡基线占位
    this.baseline.clear();
    if (!hasWave) this.baseline.rect(0, height / 2 - 1, width, 2).fill(muted);
    this.playhead.clear();
    if (live && hasWave) {
      const lw = clamp(width / 240, 1.5, 3);
      this.playhead
        .rect(clamp(width * fraction - lw / 2, 0, width - lw), 0, lw, height)
        .fill(accent);
    }
  }

  destroy() {
    this.root.destroy({ children: true });
  }
}
