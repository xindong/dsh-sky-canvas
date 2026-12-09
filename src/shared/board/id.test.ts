import { expect, spyOn, test } from "bun:test";
import { createBoardCore } from "pixiboardjs/core";
import {
  ASSET_ID_PREFIX,
  createAssetId,
  createBoardIdFactory,
  createCanvasId,
  createConnectionId,
  createNodeId,
  createPlaybookId,
  createPolishId,
  createTransactionId,
  ID_ALPHABET,
  isCurrentAssetId,
  isCurrentCanvasId,
  isCurrentConnectionId,
  isCurrentNodeId,
  isCurrentPlaybookId,
  isCurrentPolishId,
  NODE_ID_PREFIX,
} from "./id.js";
import { createNodeTypeRegistry } from "./node-types.js";

test("Cindy semantic prefixes and unambiguous alphabet match for all entity types", () => {
  expect(ID_ALPHABET).toBe("23456789abcdefghjkmnpqrstuvwxyz");
  for (const [type, prefix] of Object.entries(NODE_ID_PREFIX)) {
    const id = createNodeId(type);
    expect(id.startsWith(prefix)).toBe(true);
    expect(id.length).toBe(prefix.length + 5);
    expect(isCurrentNodeId(id, type)).toBe(true);
  }
  for (const [kind, prefix] of Object.entries(ASSET_ID_PREFIX)) {
    const id = createAssetId(kind);
    expect(id.length).toBe(prefix.length + 6);
    expect(isCurrentAssetId(id, kind)).toBe(true);
  }
  expect(isCurrentCanvasId(createCanvasId())).toBe(true);
  expect(isCurrentPlaybookId(createPlaybookId())).toBe(true);
  expect(isCurrentPolishId(createPolishId())).toBe(true);
  expect(isCurrentPlaybookId("pb_c_official")).toBe(true);
  expect(isCurrentPolishId("pp_c_official")).toBe(true);
  expect(createTransactionId()).toMatch(/^TX[23456789abcdefghjkmnpqrstuvwxyz]{8}$/);
  expect(isCurrentNodeId("old-uuid")).toBe(false);
  expect(isCurrentNodeId(createNodeId("text"), "image")).toBe(false);
});

test("collisions retry, extend the short code, and never reuse a reserved factory ID", () => {
  const random = spyOn(crypto, "getRandomValues").mockImplementation(
    <T extends ArrayBufferView | null>(buffer: T): T => {
      (buffer as Uint8Array).fill(0);
      return buffer;
    },
  );
  try {
    const occupied = new Set(["TXT22222"]);
    const factory = createBoardIdFactory(() => occupied);
    expect(factory({ kind: "node", nodeType: "text" })).toBe("TXT2222222");
    expect(factory({ kind: "node", nodeType: "text" })).toBe("TXT222222222");
    expect(createCanvasId(new Set(["CVS222222"]))).toBe("CVS22222222");
  } finally {
    random.mockRestore();
  }
});

test("SDK native node and connection creation uses the shared factory", () => {
  const core = createBoardCore({
    nodeTypes: createNodeTypeRegistry(),
    idFactory: createBoardIdFactory(),
  });
  const first = core.nodes.create({
    type: "text",
    x: 0,
    y: 0,
    width: 100,
    height: 80,
    props: { text: "a" },
  });
  const second = core.nodes.create({
    type: "text",
    x: 200,
    y: 0,
    width: 100,
    height: 80,
    props: { text: "b" },
  });
  expect(isCurrentNodeId(first.id, "text")).toBe(true);
  expect(isCurrentNodeId(second.id, "text")).toBe(true);
  const connection = core.connections.create({ source: first.id, target: second.id });
  expect(connection.id).toBe(createConnectionId(first.id, second.id));
  expect(isCurrentConnectionId(connection.id, first.id, second.id)).toBe(true);
});
