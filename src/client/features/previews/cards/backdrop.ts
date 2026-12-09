// Adapted from Cindy sky-canvas board/backdrop.ts (MIT).
import { Graphics } from "pixi.js";
import { mixColor } from "./audioCard.ts";
import type { CardTheme } from "./theme.ts";

/**
 * 节点默认的淡背景：正文色 4.5% 混入表面色，铺满整个节点。画在节点内容最下面——普通不透明图片完全盖住它，
 * 透明通道的图片（PNG、贴纸）、文字节点、图片 contain 留出的空边这些地方就有一层浅底，看起来舒服、也看得出节点范围。
 * 纯 Pixi 图形，颜色只取主题，主题切换时就地重绘。
 */
const AMOUNT = 0.045;

export class Backdrop {
  readonly root = new Graphics();
  private size = { width: 0, height: 0 };
  private off?: () => void;

  /** onRedraw：主题切换后重绘完成时通知画布刷新一帧 */
  constructor(
    private theme: CardTheme,
    onRedraw?: () => void,
  ) {
    this.off = this.theme.onChange(() => {
      this.draw();
      onRedraw?.();
    });
  }

  layout(width: number, height: number) {
    this.size = { width, height };
    this.draw();
  }

  private draw() {
    const { width, height } = this.size;
    this.root.clear();
    if (width <= 0 || height <= 0) return;
    this.root
      .rect(0, 0, width, height)
      .fill(
        mixColor(
          this.theme.color("--sky-text", 0x262626),
          this.theme.color("--sky-surface", 0xffffff),
          AMOUNT,
        ),
      );
  }

  destroy() {
    this.off?.();
    this.off = undefined;
    this.root.destroy();
  }
}
