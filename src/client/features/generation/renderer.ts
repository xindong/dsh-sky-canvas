// Source: Cindy sky-canvas board/generationRenderer.ts (MIT).
import { Container, Graphics, Sprite, Text } from "pixi.js";
import { modelLabel } from "../../../shared/schemas/image-models.js";
import type { CardTheme } from "../previews/cards/theme.ts";
import type { Aurora } from "./aurora.ts";
import { FONT, labels, mixColor, phase, sparkles } from "./cardArt.ts";
import { en } from "./common.ts";
import { GenerationMotion } from "./motion.ts";

type Node = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  name?: string;
  props: { status?: string; label?: string };
};
function create(initial: Node, ctx: { invalidate(): void }, theme: CardTheme, aurora: Aurora) {
  const displayObject = new Container();
  const panel = new Graphics(),
    shade = new Graphics(),
    halo = new Graphics(),
    icon = new Graphics();
  // 星芒路径超过 Pixi 默认的自动合批阈值，多卡时仍可与背景、文字一起绘制。
  icon.context.batchMode = "batch";
  const style = { fill: 0xffffff, fontFamily: FONT };
  const title = new Text({ text: "", style: { ...style, fontSize: 16, fontWeight: "600" } });
  const model = new Text({ text: "", style: { ...style, fontSize: 12 } });
  title.anchor.set(0.5);
  model.anchor.set(0.5);
  const light = new Sprite();
  displayObject.addChild(panel, shade, light, halo, icon, title, model);
  const motion = new GenerationMotion();
  let node = initial;
  let size = 1,
    language = 0,
    ink = 0,
    foreground = 0,
    dim = 0;
  let hint = "",
    modelName = "";
  // Synchronous providers hold the request open until the result, so after a moment the card
  // moves on to the generating look instead of saying "submitting" for minutes.
  let sent: number | undefined;
  function shown(now: number, still: boolean) {
    const status = phase(node.props.status);
    if (status !== "submitting") {
      sent = undefined;
      return status;
    }
    sent ??= now;
    return still || now - sent > 900 ? "running" : status;
  }
  function fitModel() {
    const max = node.width * 0.82;
    model.scale.set(size);
    if (model.width > max) model.scale.set((size * max) / model.width);
  }
  function animate(t: number, still: boolean) {
    const now = performance.now();
    motion.update(shown(now, still), now, still);
    const f = motion.sample(now);
    const idle = f.status === "idle";
    const y = node.height / 2;
    panel.visible = f.shade < 1;
    shade.alpha = f.shade;
    light.alpha = f.light;
    halo.visible = f.halo > 0;
    halo.alpha = f.halo;
    halo.scale.set(size * (1 + 0.7 * (1 - f.halo)));
    const breath = Math.sin(t * 2.35);
    icon.scale.set(
      size * (1 - 0.1 * f.start + 0.18 * f.boost + 0.14 * f.pulse + 0.08 * breath * f.start),
    );
    icon.y = y - (24 + 3 * f.start + 2 * f.boost + 3 * f.pulse) * size;
    icon.rotation = 0.19 * Math.sin(t * 1.4) * f.start + 0.27 * f.pulse;
    icon.alpha = 1 - f.start * (0.08 - 0.08 * Math.sin(t * 3));
    icon.tint = ink === foreground ? ink : mixColor(ink, foreground, f.shade);
    title.text = labels[f.status][language];
    title.tint = idle ? ink : foreground;
    title.alpha = f.titleAlpha;
    title.y = y + (18 - 14 * f.start + f.lift) * size;
    const text = idle ? hint : modelName;
    if (model.text !== text) {
      model.text = text;
      fitModel();
    }
    model.tint = idle ? dim : foreground;
    model.alpha = f.modelAlpha * (idle ? 1 : 0.74);
    model.y = y + (42 - 16 * f.start) * size;
  }
  function draw(next: Node) {
    node = next;
    const { width: w, height: h } = node;
    const status = shown(performance.now(), aurora.still),
      idle = status === "idle";
    displayObject.position.set(node.x, node.y);
    displayObject.rotation = node.rotation;
    displayObject.zIndex = node.zIndex;
    ink = theme.color("--sky-text");
    dim = theme.color("--sky-text-2");
    const active = status === "submitting" || status === "running";
    const surface = theme.color("--sky-surface");
    const dark = theme.dark();
    foreground = dark ? ink : surface;
    language = en() ? 1 : 0;
    size = Math.min(w / 186, h / 128, 1);
    motion.update(status, performance.now(), aurora.still);
    panel.visible = true;
    panel.clear().rect(0, 0, w, h).fill(surface);
    shade.visible = light.visible = active;
    if (active)
      shade
        .clear()
        .rect(0, 0, w, h)
        .fill(dark ? surface : ink);
    light.width = w;
    light.height = h;
    halo.visible = idle;
    icon.visible = idle || active;
    if (idle || active) {
      halo.clear().circle(0, 0, 23).fill({ color: ink, alpha: 0.07 });
      halo.position.set(w / 2, h / 2 - 24 * size);
      halo.scale.set(size);
      halo.alpha = 1;
      icon
        .clear()
        .path(sparkles)
        .circle(4, 20, 2)
        .stroke({ color: 0xffffff, width: 1.5, cap: "round", join: "round" });
      icon.tint = ink;
      icon.pivot.set(12);
      icon.scale.set(size);
      icon.alpha = 1;
      icon.rotation = 0;
      icon.position.set(w / 2, h / 2 - 24 * size);
    }
    title.scale.set(size);
    title.position.set(w / 2, h / 2 + (idle ? 18 : -10) * size);
    model.position.set(w / 2, h / 2 + (idle ? 42 : 12) * size);
    hint = en() ? "Connect media for reference" : "可连接素材作为参考";
    modelName = node.props.label ? modelLabel(node.props.label) : "";
    if (active) animate(aurora.time, aurora.still);
    else {
      title.text = labels[status]?.[language] ?? node.name ?? "";
      title.tint = status === "failed" ? theme.color("--sky-danger") : ink;
      title.alpha = model.alpha = 1;
      model.tint = dim;
      model.text = idle
        ? hint
        : node.props.status === "retry"
          ? en()
            ? "Retry download in History"
            : "请在生成记录中重试下载"
          : status === "failed" || status === "cancelled"
            ? en()
              ? "Click to edit and retry"
              : "点击修改并重试"
            : modelName;
    }
    fitModel();
    aurora.update(light, active ? animate : undefined);
    ctx.invalidate();
  }
  const offTheme = theme.onChange(() => draw(node));
  draw(node);
  return {
    displayObject,
    draw,
    off: () => {
      offTheme();
      aurora.update(light);
    },
  };
}
export const processing = (theme: CardTheme, aurora: Aurora) => ({
  create: (node: Node, ctx: { invalidate(): void }) => create(node, ctx, theme, aurora),
  update(view: ReturnType<typeof create>, node: Node) {
    view.draw(node);
  },
  destroy(view: ReturnType<typeof create>) {
    view.off();
    view.displayObject.destroy({ children: true });
  },
});
