import { expect, test } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import type { Run, Step } from "../../../shared/schemas/workflow.js";
import { providers } from "../../db/schema.js";
import { hash } from "./compile.js";
import { confirm, finish, fixture } from "./fixture.js";
import { save } from "./store.js";

test("both pre-PR-#8 and PR-#8 persisted run formats recover unchanged canvases and reject edits", async () => {
  const { workflows: w, requests, edit, language } = await fixture();
  const model = language.current();
  const row = await w.db.read((tx) => tx.select().from(providers).get());
  if (!row) throw Error("missing provider");
  const connection = hash(row);
  const firstDone = await finish(
    w,
    (await w.confirm(confirm(await w.preview({ canvasId: "a", nodeId: "first" })))).id,
  );
  const doneStep = firstDone.steps.find((s) => s.id === "first");
  if (!doneStep) throw Error("missing first");

  const makeSteps = (withFrame: boolean): Step[] => {
    const out: Step[] = [];
    const base = (id: string, inputs: string[]) => ({
      id,
      ...(withFrame ? { frameId: "flow" } : {}),
      inputs,
      key: "",
      prompt: "",
    });
    const specs: Step[] = [
      { ...base("note", []), type: "text", state: "input", output: "origami" },
      {
        ...base("llm", ["note"]),
        type: "llm",
        state: "pending",
        prompt: "describe",
        format: "text",
      },
      {
        ...base("first", ["llm"]),
        type: "processing",
        state: "pending",
        prompt: "first",
        generation: { providerId: row.id, model: "gpt-image-2.6-flare", params: {}, connection },
      },
      {
        ...base("last", ["first"]),
        type: "processing",
        state: "pending",
        prompt: "last",
        generation: { providerId: row.id, model: "gpt-image-2.6-flare", params: {}, connection },
      },
    ];
    for (const s of specs) {
      s.key = hash([s, model, s.inputs.map((i) => out.find((p) => p.id === i)?.key)]);
      out.push(s);
    }
    return out;
  };

  for (const [tag, withFrame] of [
    ["pre-v8", false],
    ["v8", true],
  ] as const) {
    const raw = makeSteps(withFrame);
    const savedRun: Run = {
      id: `run-${tag}`,
      canvasId: "a",
      frameId: "flow",
      rerun: false,
      expires: 999999,
      model,
      signature: "sig",
      graph: hash(raw.map((s) => s.key)),
      created: 2,
      status: "running",
      steps: raw.map((s) =>
        s.id === "llm"
          ? { ...s, state: "succeeded", output: "paper bird" }
          : s.id === "first"
            ? { ...s, state: "succeeded", jobId: doneStep.jobId, asset: doneStep.asset }
            : s,
      ),
    };
    const before = requests.length;
    await w.db.write((tx) => save(tx, savedRun));
    await w.recover();
    expect((await finish(w, savedRun.id)).status).toBe("succeeded");
    expect(requests.length).toBe(before + 1);
  }
  const staleV8 = makeSteps(true);
  await w.db.write((tx) =>
    save(tx, {
      id: "stale-v8",
      canvasId: "a",
      frameId: "flow",
      rerun: false,
      expires: 999999,
      model,
      signature: "sig",
      graph: hash(staleV8.map((s) => s.key)),
      created: 3,
      status: "running",
      steps: staleV8,
    }),
  );
  await edit((d) => {
    d.nodes[1].props = { text: "tampered" };
  });
  const countBefore = requests.length;
  await w.recover();
  await delay(80);
  expect((await w.get("stale-v8"))?.status).toBe("failed");
  expect(requests.length).toBe(countBefore);
});
