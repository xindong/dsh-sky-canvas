import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase } from "../../db/index.js";
import { jobs } from "../../db/schema.js";
import { masterKey, Providers } from "./providers.js";
import { Generation } from "./service.js";

test("reopen persisted database, keep encrypted credentials and do not repost ambiguous submissions", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sky-test-"));
  const path = join(dir, "db");
  const secret = join(dir, "key");
  let db = await createDatabase(path);
  try {
    const catalog = new Providers(db, await masterKey(secret));
    const providerId = randomUUID(),
      id = randomUUID();
    const model = "gpt-image-1";
    await catalog.configure({
      config: {
        id: providerId,
        protocol: "OpenAI",
        base: "https://example.invalid",
        name: "Test",
        auth: "bearer",
        models: [model],
      },
      key: "mock",
      op: "save",
    });
    await db.write(async (tx) => {
      await tx.insert(jobs).values({
        id,
        created: 1,
        data: {
          id,
          providerId,
          model,
          canvasId: "gone",
          created: 1,
          nodeId: "gone",
          status: "submitting",
          prompt: "test",
          sources: [],
          params: {},
        },
      });
    });
    db.close();
    db = await createDatabase(path);
    const service = new Generation(new Providers(db, await masterKey(secret)));
    expect((await stat(secret)).mode & 0o777).toBe(0o600);
    expect((await service.catalog.lookup(providerId)).key).toBe("mock");
    await service.recover();
    expect((await service.get(id))?.data.status).toBe("unknown");
    expect(await service.action(id, "resume")).toBe(false);
    service.dispose();
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
