// Adapted from Cindy board/mediaRenderer.ts (MIT).
import { layoutTextNode, resolveTextNoteColors } from "pixiboardjs";
import { textTheme } from "../../canvases/board/theme.ts";
import type { CardTheme } from "./theme.ts";

function mixRgb(base: number, target: number, ratio: number): number {
  const br = (base >> 16) & 0xff,
    bg = (base >> 8) & 0xff,
    bb = base & 0xff;
  const tr = (target >> 16) & 0xff,
    tg = (target >> 8) & 0xff,
    tb = target & 0xff;
  const r = Math.round(br + (tr - br) * ratio);
  const g = Math.round(bg + (tg - bg) * ratio);
  const b = Math.round(bb + (tb - bb) * ratio);
  return (r << 16) | (g << 8) | b;
}

/** 把 SDK 原生便签底板改画为「直角 + 右上角折角」经典便签造型（无圆角；纯文字模式不改动）。 */
export function drawFoldedNoteBg(view: any, node: any, theme: CardTheme, host: HTMLElement) {
  const bg = view?.state?.bg;
  if (!bg?.clear || !bg.moveTo || !bg.lineTo || !bg.closePath) return;
  const props =
    node?.props && typeof node.props === "object" && !Array.isArray(node.props) ? node.props : {};
  const layout = layoutTextNode(
    props,
    { width: node.width, height: node.height },
    { fallbackName: node.name },
  );
  if (layout.variant !== "note") return;

  const w = Math.max(1, node.width);
  const h = Math.max(1, node.height);
  const fold = Math.max(14, Math.min(28, Math.round(Math.min(w, h) * 0.11)));
  const rawStyle =
    props.style && typeof props.style === "object" && !Array.isArray(props.style)
      ? props.style
      : {};
  const colors = resolveTextNoteColors(layout.variant, layout.tone, textTheme(host));
  const fill = theme.parse(
    typeof rawStyle.backgroundColor === "string" || typeof rawStyle.backgroundColor === "number"
      ? rawStyle.backgroundColor
      : colors.background,
  );
  const border = theme.parse(
    typeof rawStyle.borderColor === "string" || typeof rawStyle.borderColor === "number"
      ? rawStyle.borderColor
      : colors.border,
  );
  const dark = theme.dark();
  const flapColor = dark ? mixRgb(fill.color, 0xffffff, 0.13) : mixRgb(fill.color, 0x000000, 0.1);

  bg.clear();
  // 1. 柔和投影（同样切掉右上角，无圆角）
  bg.moveTo(0, 3)
    .lineTo(w - fold, 3)
    .lineTo(w, fold + 3)
    .lineTo(w, h + 3)
    .lineTo(0, h + 3)
    .closePath()
    .fill({ color: theme.color("--sky-text"), alpha: dark ? 0.28 : 0.08 });
  // 2. 便签主体（左上/左下/右下纯直角，右上斜切）
  bg.moveTo(0, 0)
    .lineTo(w - fold, 0)
    .lineTo(w, fold)
    .lineTo(w, h)
    .lineTo(0, h)
    .closePath()
    .fill(fill);
  if (border.alpha > 0) {
    bg.moveTo(0.5, 0.5)
      .lineTo(w - fold, 0.5)
      .lineTo(w - 0.5, fold)
      .lineTo(w - 0.5, h - 0.5)
      .lineTo(0.5, h - 0.5)
      .closePath()
      .stroke({ width: 1, color: border.color, alpha: border.alpha });
  }
  // 3. 折角下方微弱投影，增强纸张立体感
  bg.moveTo(w - fold, 0)
    .lineTo(w - fold - 1.5, fold + 1.5)
    .lineTo(w, fold)
    .closePath()
    .fill({ color: 0x000000, alpha: dark ? 0.24 : 0.07 });
  // 4. 右上角翻折三角与折痕描边
  bg.moveTo(w - fold, 0)
    .lineTo(w - fold, fold)
    .lineTo(w, fold)
    .closePath()
    .fill({ color: flapColor, alpha: fill.alpha });
  if (border.alpha > 0) {
    bg.moveTo(w - fold + 0.5, 0.5)
      .lineTo(w - fold + 0.5, fold - 0.5)
      .lineTo(w - 0.5, fold - 0.5)
      .stroke({ width: 1, color: border.color, alpha: Math.min(1, border.alpha * 1.15) });
  }
}
