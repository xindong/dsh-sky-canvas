import { Container, Graphics, Text } from "pixi.js";
import type { Job } from "../../../shared/schemas/generation.ts";
import type { CardTheme } from "../previews/cards/theme.ts";
import { status } from "./common.ts";

type Node = { width: number; height: number; name: string; props: { status: Job["status"] } };
export function processing(theme: CardTheme) {
  function create(node: Node, ctx: { invalidate(): void }) {
    const displayObject = new Container();
    const background = new Graphics();
    const label = new Text({ text: "", style: { fontSize: 15, align: "center", lineHeight: 24 } });
    label.anchor.set(0.5);
    displayObject.addChild(background, label);
    const draw = (n: Node) => {
      node = n;
      background
        .clear()
        .roundRect(0, 0, n.width, n.height, 14)
        .fill(theme.color("--sky-surface"))
        .stroke({ color: theme.color("--sky-select"), width: 1 });
      label.text = "✦  " + status(n.props.status) + "\n" + n.name;
      label.style.fill = theme.color("--sky-text");
      label.position.set(n.width / 2, n.height / 2);
      label.scale.set(1);
      label.scale.set(Math.min(1, (n.width * 0.9) / label.width, (n.height * 0.9) / label.height));
    };
    draw(node);
    const off = theme.onChange(() => {
      draw(node);
      ctx.invalidate();
    });
    return { displayObject, draw, off };
  }
  return {
    create,
    update(view: ReturnType<typeof create>, node: Node) {
      view.draw(node);
    },
    destroy(view: ReturnType<typeof create>) {
      view.off();
      view.displayObject.destroy({ children: true });
    },
  };
}
