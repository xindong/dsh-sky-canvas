import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-client-ui-renderer/client";
import type {} from "@deepseek-ai/dsh-client-ui-sidebar-right/client";
import { App } from "../client/App.tsx";
import css from "../client/app.css?inline";
export const inject = ["slots", "sidebarRightTabs"];
export function apply(ctx: Context) {
  ctx.effect(() => {
    const style = document.createElement("style");
    style.dataset.plugin = "dsh-sky-canvas";
    style.textContent = css;
    document.head.append(style);
    return () => style.remove();
  }, "sky-canvas: scoped styles");
  ctx.effect(
    () =>
      ctx.sidebarRightTabs.register({
        id: "dsh-sky-canvas",
        kind: "sky-canvas",
        title: () => "无界画布",
        keepMounted: true,
        guide: [
          {
            id: "open",
            order: 70,
            title: () => "无界画布",
            description: () => "创建与查看本地画布",
          },
        ],
      }),
    "sky-canvas: tab",
  );
  ctx.effect(
    () =>
      ctx.slots.inject("sidebar.right.pane.tab", () =>
        ctx.slots.register({ name: "sidebar.right.pane.tab", key: "dsh-sky-canvas" }, App),
      ),
    "sky-canvas: body",
  );
  ctx.effect(
    () =>
      ctx.slots.inject("sidebar.right.pane.tab.title", () =>
        ctx.slots.register({ name: "sidebar.right.pane.tab.title", key: "dsh-sky-canvas" }, () => (
          <span>无界画布</span>
        )),
      ),
    "sky-canvas: title",
  );
}
