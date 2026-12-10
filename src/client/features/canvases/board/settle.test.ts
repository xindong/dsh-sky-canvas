import { afterEach, expect, test } from "bun:test";
import { createPixiBoard, type PixiBoard } from "pixiboardjs";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import { settleNodes } from "./settle.ts";

let board: PixiBoard | undefined;
afterEach(async () => {
  await board?.destroy();
  board = undefined;
});

const service = (
  info: Record<string, { intrinsicWidth?: number; intrinsicHeight?: number; duration?: number }>,
) => ({
  acquireTexture: async () => ({ release() {} }),
  knownInfo: (id: string) => info[id],
});
async function media(type: string, id: string, width: number, height: number) {
  board =
    board ??
    (await createPixiBoard({ headless: true, core: { nodeTypes: createNodeTypeRegistry() } }));
  await board.ready;
  await board.nodes.create({
    id,
    type,
    x: 0,
    y: 0,
    width,
    height,
    assetRefs: { primary: { assetId: id, variant: "original" } },
    props: { name: id },
  } as never);
  return board;
}

test("settling records the real size and fixes the placeholder's proportions, keeping the width", async () => {
  const b = await media("image", "wide", 360, 300);
  let finished = 0;
  await settleNodes(
    b,
    service({ wide: { intrinsicWidth: 1600, intrinsicHeight: 400 } }),
    ["wide"],
    () => finished++,
  );
  expect(finished).toBe(1);
  expect(b.nodes.get("wide")).toMatchObject({
    width: 360,
    height: 90,
    props: { intrinsicWidth: 1600, intrinsicHeight: 400 },
  });
});

test("a flipped orientation takes the default size for the new shape (a landscape PDF placed as portrait)", async () => {
  const b = await media("file", "pdf", 212, 300);
  await settleNodes(b, service({ pdf: { intrinsicWidth: 842, intrinsicHeight: 595 } }), ["pdf"]);
  const node = b.nodes.get("pdf");
  expect(node && node.width > node.height).toBe(true);
});

test("audio keeps its card shape and only learns its duration; unknown previews change nothing", async () => {
  const b = await media("audio", "song", 320, 96);
  await media("image", "ghost", 100, 100);
  await settleNodes(
    b,
    service({ song: { intrinsicWidth: 10, intrinsicHeight: 500, duration: 183 } }),
    ["song", "ghost"],
  );
  expect(b.nodes.get("song")).toMatchObject({ width: 320, height: 96, props: { duration: 183 } });
  expect(b.nodes.get("ghost")).toMatchObject({ width: 100, height: 100 });
});
