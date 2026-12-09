// Adapted from Cindy sky-canvas board/fileCard.ts (MIT).
import { Container, Graphics, Text } from "pixi.js";
import { layoutFileCard } from "./file-card-layout.ts";
import { GLYPHS } from "./file-glyphs.ts";
import type { FileCategory } from "./file-info.ts";

const FONT = "Inter, system-ui, -apple-system, PingFang SC, Segoe UI, sans-serif";

import type { CardTheme } from "./theme.ts";

/**
 * 默认文件卡片：所有没有专用解析的节点（压缩包、设计稿、3D 等）、素材加载中的节点、类型未注册的节点共用。
 * 样式见 design/default-card.html：无边框；折角纸页带两层错开的半透明投影；纸里按文件大类画小图标；
 * 扩展名做成主题色的药丸标签压在纸页下沿；标签下一行文件大小；背景右下角一层很淡的大图标水印。
 * 全部是 Graphics 和 Text，几何是节点宽高的函数，随节点缩放；颜色只取主题，主题切换时就地重绘。
 * 节点缩小时按短边逐级收起：< 150 去掉文件大小，< 100 去掉纸里的小图标，< 48 只剩底色和纸页。
 */
export type FileCardInput = {
  width: number;
  height: number;
  node: { type?: string; name?: string; props?: Record<string, unknown> };
};

export class FileCard {
  readonly root = new Container();
  bg = new Graphics();
  watermark = new Graphics();
  watermarkClip = new Graphics();
  shadow = new Graphics();
  paper = new Graphics();
  glyph = new Graphics();
  glyphText = this.text("Aa", 700);
  badge = new Graphics();
  label = this.text("", 700);
  meta = this.text("", 400);
  last?: FileCardInput;
  off?: () => void;
  styleKey = new Map<Text, string>();

  /** onRedraw：主题切换后重绘完成时通知画布刷新一帧 */
  constructor(
    readonly theme: CardTheme,
    onRedraw?: () => void,
  ) {
    this.watermark.mask = this.watermarkClip;
    this.root.addChild(
      this.bg,
      this.watermark,
      this.watermarkClip,
      this.shadow,
      this.paper,
      this.glyph,
      this.glyphText,
      this.badge,
      this.label,
      this.meta,
    );
    this.off = this.theme.onChange(() => {
      if (this.last) {
        this.layout(this.last);
        onRedraw?.();
      }
    });
  }

  text(value: string, weight: number): Text {
    const t = new Text({
      text: value,
      style: { fontFamily: FONT, fontSize: 12, fontWeight: String(weight) as never, fill: 0 },
    });
    t.anchor.set(0.5);
    return t;
  }

  /** 文字样式只在变化时才更新（Pixi 文字改样式要重新生成纹理） */
  style(t: Text, text: string, size: number, color: number, letterSpacing = 0) {
    const key = `${text}|${size.toFixed(1)}|${color}|${letterSpacing.toFixed(2)}`;
    if (this.styleKey.get(t) === key) return;
    this.styleKey.set(t, key);
    t.text = text;
    t.style.fontSize = size;
    t.style.fill = color;
    t.style.letterSpacing = letterSpacing;
  }

  layout(input: FileCardInput) {
    layoutFileCard(this, input);
  }

  /** 画类别图标：font 用文字「Aa」，其余用线条；stroke 宽度按单位框给（外层 scale 会放大） */
  drawGlyph(
    g: Graphics,
    category: FileCategory,
    width: number,
    color: number,
    alpha: number,
    aa: Text,
    inPaper: boolean,
  ) {
    if (category === "font") {
      if (inPaper) {
        aa.visible = true;
        this.style(aa, "Aa", 62 * (this.glyph.scale.x || 1), color);
        aa.position.set(
          this.glyph.x + 50 * this.glyph.scale.x,
          this.glyph.y + 46 * this.glyph.scale.x,
        );
      }
      return;
    }
    if (inPaper) aa.visible = false;
    GLYPHS[category](g);
    g.stroke({ width, color, alpha, cap: "round", join: "round" });
  }

  destroy() {
    this.off?.();
    this.off = undefined;
    this.root.destroy({ children: true });
  }
}
