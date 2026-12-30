import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import type { Run } from "../../../shared/schemas/workflow.js";
import { assetItems, jobs } from "../../db/schema.js";
import { assetRecord, registerAsset } from "../assets/storage.js";
import { png } from "../generation/fixture.js";
import { maxReferenceBytes } from "../generation/limits.js";
import { fixture, scope } from "./fixture.js";
import { save } from "./store.js";

for (const status of ["running", "downloading"] as const) {
  test("cancel and restart with a " + status + " job", async () => {
    const { workflows: w, requests, service } = await fixture();
    const run: Run = { ...(await w.preview(scope)), created: 1, status: "running" };
    const step = run.steps[2],
      id = crypto.randomUUID();
    const g = step.generation;
    if (!g) throw Error("fixture");
    step.state = "running";
    step.jobId = id;
    await w.db.write(async (tx) => {
      await save(tx, run);
      await tx.insert(jobs).values({
        id,
        created: 1,
        data: {
          id,
          created: 1,
          status,
          model: g.model,
          providerId: g.providerId,
          params: {},
          prompt: "test",
          sources: [],
          nodeId: step.id,
          canvasId: "a",
          flow: { runId: run.id, frameId: "flow", assets: [] },
        },
      });
    });
    const row = await service.get(id);
    if (!row) throw Error("fixture");
    // Even with no post-commit transport cleanup, the database is consistent.
    service.stopCancelled = () => {
      throw Error("interrupted");
    };
    await expect(w.cancel(run.id)).rejects.toThrow("interrupted");
    expect((await w.get(run.id))?.status).toBe("cancelled");
    expect((await service.get(id))?.data.status).toBe("cancelled");
    // A database from before atomic cancellation can still have an active job.
    await w.db.write(async (tx) => {
      await tx.update(jobs).set({ data: row.data }).where(eq(jobs.id, id));
    });
    await service.recover();
    await w.recover();
    expect((await service.get(id))?.data.status).toBe("cancelled");
    expect(requests).toHaveLength(0);
  });
}
test("preview checks the aggregate bytes per consumer before a paid upstream step", async () => {
  const { workflows: w, requests, prompts, edit } = await fixture();
  const row = await w.db.write((tx) =>
    registerAsset(
      tx,
      { kind: "image", name: "test.png", mime: "image/png" },
      Buffer.from(png, "base64"),
    ),
  );
  await edit((d) => {
    d.assets.push(assetRecord(row));
    for (const id of ["i1", "i2"]) {
      d.nodes.push({
        ...d.nodes[1],
        id,
        type: "image",
        props: {},
        assetRefs: { primary: { assetId: row.id, variant: "original" } },
      });
      const connections = d.metadata?.connections;
      if (!Array.isArray(connections)) throw Error("fixture");
      connections.push({ id: "edge" + id, source: id, target: "first", kind: "data" });
    }
  });
  const resize = (size: number) =>
    w.db.write(async (tx) => {
      await tx.update(assetItems).set({ size }).where(eq(assetItems.id, row.id));
    });
  await resize(maxReferenceBytes / 2);
  const preview = await w.preview(scope);
  await resize(maxReferenceBytes / 2 + 1);
  await expect(w.preview(scope)).rejects.toThrow("reference_size");
  await expect(
    w.confirm({ id: preview.id, signature: preview.signature, confirm: true }),
  ).rejects.toThrow("reference_size");
  expect(requests).toHaveLength(0);
  expect(prompts).toHaveLength(0);
});
