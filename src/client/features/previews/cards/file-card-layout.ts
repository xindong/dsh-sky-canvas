import { mixColor } from "./audioCard.ts";
import { type Pt, poly } from "./file-glyphs.ts";
import { fileCardInfo } from "./file-info.ts";
import type { FileCard, FileCardInput } from "./fileCard.ts";
export function layoutFileCard(card: FileCard, input: FileCardInput) {
  card.last = input;
  const w = Math.max(1, input.width),
    h = Math.max(1, input.height),
    m = Math.min(w, h);
  const info = fileCardInfo(input.node);
  const ink = card.theme.color("--sky-text", 0x262626),
    surface = card.theme.color("--sky-surface", 0xffffff);
  const accent = card.theme.color("--sky-select", 0x262626),
    accentFg = card.theme.color("--sky-cta-fg", 0xffffff);
  const mid = mixColor(ink, surface, 0.52);

  card.bg
    .clear()
    .rect(0, 0, w, h)
    .fill(mixColor(ink, surface, 0.09));

  // 纸页尺寸与位置（宽高中较小的一边做基准，居中）
  const sh = m * 0.52,
    sw = sh * 0.78,
    fold = sw * 0.28,
    sx = (w - sw) / 2,
    sy = h * 0.44 - sh / 2;
  const outline = (dx = 0, dy = 0): Pt[] => [
    [sx + dx, sy + dy],
    [sx + sw - fold + dx, sy + dy],
    [sx + sw + dx, sy + fold + dy],
    [sx + sw + dx, sy + sh + dy],
    [sx + dx, sy + sh + dy],
  ];

  // 水印：同一个类别图标放大，右下角对齐，被节点边界裁掉
  const wm = m * 1.1;
  card.watermarkClip.clear().rect(0, 0, w, h).fill(0xffffff);
  card.watermark.clear().position.set(w - wm * 0.7, h - wm * 0.62);
  card.watermark.scale.set(wm / 100);
  card.drawGlyph(card.watermark, info.category, 4, ink, 0.04, card.glyphText, false);

  card.shadow.clear();
  poly(card.shadow, outline(m * 0.03, m * 0.05));
  card.shadow.fill({ color: ink, alpha: 0.04 });
  poly(card.shadow, outline(m * 0.012, m * 0.022));
  card.shadow.fill({ color: ink, alpha: 0.07 });
  card.paper.clear();
  poly(card.paper, outline());
  card.paper.fill(surface);
  poly(card.paper, [
    [sx + sw - fold, sy],
    [sx + sw - fold, sy + fold],
    [sx + sw, sy + fold],
  ]);
  card.paper.fill(mixColor(ink, surface, 0.12));

  // 纸里的类别图标
  const showGlyph = m >= 100;
  const gs = (sw * 0.72) / 100;
  card.glyph.clear().position.set(sx + (sw - 100 * gs) / 2, sy + sh * 0.1);
  card.glyph.scale.set(gs);
  card.glyph.visible = showGlyph;
  if (showGlyph) card.drawGlyph(card.glyph, info.category, 6, mid, 1, card.glyphText, true);
  else card.glyphText.visible = false;

  // 扩展名标签：主题色药丸，压在纸页下沿
  const small = m < 48;
  const fs = Math.max(7, Math.min(sw * 0.19, 26));
  card.badge.clear();
  card.label.visible = !small;
  card.badge.visible = !small;
  let badgeBottom = sy + sh;
  if (!small) {
    card.style(card.label, info.label, fs, accentFg, fs * 0.06);
    const bw = card.label.width + fs * 1.6,
      bh = fs * 1.95,
      by = sy + sh - bh / 2;
    card.badge.roundRect((w - bw) / 2, by, bw, bh, bh / 2).fill(accent);
    card.label.position.set(w / 2, by + bh / 2);
    badgeBottom = by + bh;
  }
  // 文件大小：标签下一行
  const showMeta = m >= 150 && !!info.size;
  card.meta.visible = showMeta;
  if (showMeta) {
    card.style(card.meta, info.size, Math.max(9, m * 0.06), mixColor(ink, surface, 0.45));
    card.meta.position.set(w / 2, badgeBottom + m * 0.085);
  }
}
