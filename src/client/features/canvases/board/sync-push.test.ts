import { afterEach, expect, test } from "bun:test";
import { callCanvasAgent } from "../../../../server/features/canvases/agent.ts";
import { holdOperation } from "../feedback.ts";
import { syncFixture } from "./sync.fixture.ts";

const fixture = syncFixture();
afterEach(fixture.teardown);

async function agentWrites(count: number) {
  const written = await callCanvasAgent(fixture.state.database, "board", "canvas.write", {
    type: "create",
    nodes: Array.from({ length: count }, (_, i) => ({ type: "text", content: `n${i}` })),
  });
  expect(written.ok).toBe(true);
  return (written as { data: { nodes: { id: string }[] } }).data.nodes.map((n) => n.id);
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

test("a pushed document event pulls and applies the Agent's write without polling", async () => {
  const { board } = await fixture.setup();
  const ids = await agentWrites(2);
  expect(ids.some((id) => board.nodes.get(id))).toBe(false);
  fixture.push({ type: "changed", topics: ["canvases"] }); // other topics do not touch the board
  await settle();
  expect(ids.some((id) => board.nodes.get(id))).toBe(false);
  fixture.push({ type: "changed", topics: ["document"] });
  await settle();
  expect(ids.every((id) => board.nodes.get(id))).toBe(true);
});

test("ready (connect or reconnect) reconciles anything missed while disconnected", async () => {
  const { board } = await fixture.setup();
  const ids = await agentWrites(1);
  fixture.push({ type: "ready", importing: {} });
  await settle();
  expect(board.nodes.get(ids[0] as string)).toBeDefined();
});

test("a locked board takes no pushed changes; unlocking reconciles the whole batch at once", async () => {
  const { board, sync } = await fixture.setup();
  const release = holdOperation("agent-import", "导入", "进行中");
  const ids = await agentWrites(2);
  fixture.push({ type: "changed", topics: ["document"] });
  await settle();
  expect(ids.some((id) => board.nodes.get(id))).toBe(false);
  release();
  await sync.refresh();
  expect(ids.every((id) => board.nodes.get(id))).toBe(true);
});

test("events arriving in a burst collapse into pulls, never a pile-up", async () => {
  const { board } = await fixture.setup();
  const ids = await agentWrites(1);
  let reads = 0;
  const original = globalThis.fetch;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    if (String(input).endsWith("/revision")) reads++;
    return original(input, init);
  }) as typeof fetch;
  for (let i = 0; i < 20; i++) fixture.push({ type: "changed", topics: ["document"] });
  await settle();
  expect(board.nodes.get(ids[0] as string)).toBeDefined();
  expect(reads).toBeLessThanOrEqual(3);
});
