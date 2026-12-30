import { Container, Graphics, Text } from "pixi.js";
import type { BoardNode } from "pixiboardjs/core";
import { en } from "../../generation/common.ts";
import type { CardTheme } from "./theme.ts";

function create(initial: BoardNode, ctx: { invalidate(): void }, theme: CardTheme) {
  const displayObject = new Container();
  const bg = new Graphics();
  const title = new Text({ text: "", style: { fontSize: 16, fontWeight: "600" } });
  const body = new Text({
    text: "",
    style: { fontSize: 14, lineHeight: 21, wordWrap: true, breakWords: true },
  });
  const clip = new Graphics();
  displayObject.addChild(bg, title, body, clip);
  title.position.set(16, 14);
  body.position.set(16, 48);
  title.mask = clip;
  body.mask = clip;
  let node = initial;
  const redraw = () => {
    const { width: w, height: h, type, name, props } = node;
    displayObject.position.set(node.x, node.y);
    displayObject.rotation = node.rotation;
    displayObject.zIndex = node.zIndex;
    displayObject.visible = node.visible !== false;
    const frame = type === "frame";
    const data = props as Record<string, unknown>;
    bg.clear()
      .roundRect(0, 0, w, h, 14)
      .fill({
        color: theme.color(frame ? "--sky-select" : "--sky-surface"),
        alpha: frame ? 0.05 : 1,
      })
      .stroke({ width: 1.5, color: theme.color("--sky-select"), alpha: 0.5 });
    clip
      .clear()
      .rect(8, 8, Math.max(0, w - 16), Math.max(0, h - 16))
      .fill(theme.color("--sky-surface"));
    title.text = name || (frame ? (en() ? "Workflow" : "创作流") : "LLM");
    title.tint = theme.color("--sky-text");
    body.style.wordWrapWidth = Math.max(1, w - 32);
    body.tint = theme.color("--sky-text-2");
    body.text = frame
      ? ""
      : String(data.output || data.prompt || (en() ? "Enter instructions" : "输入指令")).slice(
          0,
          1200,
        );
    ctx.invalidate();
  };
  redraw();
  const off = theme.onChange(redraw);
  return {
    displayObject,
    update(next: BoardNode) {
      node = next;
      redraw();
    },
    destroy() {
      off();
      displayObject.destroy({ children: true });
    },
  };
}
type View = ReturnType<typeof create>;
export function flowCard(theme: CardTheme) {
  return {
    create: (node: BoardNode, ctx: { invalidate(): void }) => create(node, ctx, theme),
    update: (view: View, n: BoardNode) => view.update(n),
    destroy: (view: View) => view.destroy(),
  };
}
