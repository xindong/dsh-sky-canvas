import { setTimeout as delay } from "node:timers/promises";
import { type BoardDocument, createBoardCore } from "pixiboardjs/core";
import { createNodeTypeRegistry } from "../../../shared/board/node-types.js";
import type { Plan } from "../../../shared/schemas/workflow.js";

import { loadDocument, persistDocument } from "../canvases/documents.js";
import { cleanup, setup } from "../generation/fixture.js";
import { Workflows } from "./service.js";

export const scope = { canvasId: "a", frameId: "flow" };
export const confirm = ({ id, signature }: Plan) => ({ id, signature, confirm: true });
export async function finish(s: Workflows, id: string) {
  for (let i = 0; i < 300; i++) {
    const run = await s.get(id);
    if (run && run.status !== "running") return run;
    await delay(15);
  }
  throw Error("timeout");
}
export async function fixture() {
  const { service, config, requests } = await setup();
  const { db } = service;
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry() });
  const target = config.id + "/" + config.models[0];
  for (const [id, type] of [
    ["flow", "frame"],
    ["note", "text"],
    ["llm", "llm"],
    ["first", "processing"],
    ["last", "processing"],
  ]) {
    core.nodes.create({
      id,
      type,
      x: 10,
      y: 20,
      width: 220,
      height: 140,
      parentId: id === "flow" ? undefined : "flow",
      props:
        type === "text"
          ? { text: "origami" }
          : type === "llm"
            ? { prompt: "describe" }
            : { status: "idle", draft: { target, intent: id } },
    });
  }
  for (const [source, target] of [
    ["note", "llm"],
    ["llm", "first"],
    ["first", "last"],
  ])
    core.connections.create({ source, target, kind: "data" });
  const edit = (fn: (doc: BoardDocument) => void) =>
    db.write(async (tx) => {
      const d = await loadDocument(tx, "a");
      if (!d) throw Error("fixture");
      fn(d);
      d.revision++;
      await persistDocument(tx, "a", d);
    });
  await edit((d) => Object.assign(d, core.document.toJSON()));
  const prompts: string[] = [];
  const language = {
    current: () => ({ provider: "fake", model: "offline" }),
    complete: async (_model: unknown, prompt: string, _signal: AbortSignal) => {
      prompts.push(prompt);
      return "paper bird";
    },
  };
  let now = 100;
  const workflows = new Workflows(service, language, () => now++);
  cleanup.unshift(() => workflows.dispose());
  return {
    workflows,
    requests,
    prompts,
    language,
    service,
    edit,
    expire: () => {
      now += 310000;
    },
  };
}
