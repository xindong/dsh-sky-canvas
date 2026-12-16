import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { useCanvasState } from "../canvases/state.ts";
import { useSettings } from "../settings/store.ts";
import { settings, useGeneration, useProviders } from "./common.ts";
import { History } from "./History.tsx";
import { generateAction } from "./menu.ts";
import { Providers } from "./Providers.tsx";

test("context menu filters image references, provider and history tabs render offline", () => {
  const q = new QueryClient();
  const created: unknown[] = [];
  const linked: string[] = [];
  const engine = {
    board: {
      transaction: (_: string, run: () => void) => run(),
      connections: { create: (c: { source: string }) => linked.push(c.source) },
      nodes: {
        list: () => [{ id: "img", type: "image", zIndex: 0 }],
        create: (n: { type: string; props: unknown }) => created.push([n.type, n.props]),
        get: (id: string) => ({
          type: id === "img" ? "image" : "text",
          assetRefs: { primary: { assetId: "test" } },
        }),
      },
      selection: { get: () => ["img", "note"], set: () => {} },
    },
  } as unknown as ReadyBoard;
  const original = useCanvasState.getState();
  try {
    useCanvasState.setState({ selectedId: "board" });
    generateAction(engine, { at: { x: 10, y: 10 }, nodeId: "img" })[0].run();
    expect(created).toEqual([["processing", { status: "idle" }]]);
    expect(linked).toEqual(["img"]);
    q.setQueryData(
      ["generation", "providers"],
      [
        {
          id: "p",
          name: "Test provider",
          models: ["gpt-image-1", "gpt-image-1.5", "gpt-image-2.6-sunburst"],
          protocol: "OpenAI",
          base: "https://example.org",
        },
      ],
    );
    const render = () =>
      renderToStaticMarkup(
        createElement(
          QueryClientProvider,
          { client: q },
          createElement(useGeneration.getState().tab === "history" ? History : Providers),
        ),
      );
    expect(
      renderToStaticMarkup(
        createElement(QueryClientProvider, { client: q }, createElement(CachedChoices)),
      ),
    ).toBe("gpt-image-2.6-sunburst");
    settings("providers");
    expect(render()).toContain("添加连接");
    expect(render()).toContain("Test provider");
    expect(useSettings.getState().open).toBe(true);
    q.setQueryData(
      ["generation", "history"],
      [{ id: "job", status: "retry", params: {}, created: 0 }],
    );
    settings("history");
    expect(render()).toContain("重试下载");
  } finally {
    q.clear();
    useCanvasState.setState(original);
    useSettings.getState().setOpen(false);
    useGeneration.setState({ tab: "general" });
  }
});

function CachedChoices() {
  return (
    useProviders()
      .data?.flatMap((p) => p.models)
      .join(",") ?? ""
  );
}
