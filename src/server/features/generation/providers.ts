import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import {
  type connection,
  currentProvider,
  mappedId,
  type Provider,
  supported,
} from "../../../shared/schemas/generation.js";
import { nativeId } from "../../../shared/schemas/image-models.js";
import type { CanvasDatabase } from "../../db/index.js";
import { providers } from "../../db/schema.js";
import { models } from "./transport.js";

export async function masterKey(path: string) {
  try {
    await writeFile(path, randomBytes(32), { mode: 0o600, flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  const key = await readFile(path);
  if (key.length !== 32) throw Error("Invalid generation key");
  return key;
}
export class Providers {
  constructor(
    readonly db: CanvasDatabase,
    private master: Buffer,
  ) {}
  seal(value: string, context: string) {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", this.master, iv);
    cipher.setAAD(Buffer.from(context));
    return Buffer.concat([
      iv,
      cipher.update(value, "utf8"),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString("base64");
  }
  open(value: string, context: string) {
    const data = Buffer.from(value, "base64");
    const cipher = createDecipheriv("aes-256-gcm", this.master, data.subarray(0, 12));
    cipher.setAAD(Buffer.from(context));
    cipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString();
  }
  list() {
    return this.db.read(async (tx) =>
      (await tx.select({ config: providers.config }).from(providers)).map((r) =>
        currentProvider(r.config),
      ),
    );
  }
  remove(id: string) {
    return this.db.write(async (tx) => {
      await tx.delete(providers).where(eq(providers.id, id));
    });
  }
  async lookup(id: string) {
    const row = await this.db.read((tx) =>
      tx.select().from(providers).where(eq(providers.id, id)).get(),
    );
    if (!row) throw Error("connection");
    return { config: currentProvider(row.config), key: this.open(row.secret, binding(row.config)) };
  }
  async configure({ config, key, op }: z.infer<typeof connection>) {
    if (!key) {
      const prev = await this.lookup(config.id);
      if (binding(prev.config) !== binding(config)) throw Error("key required");
      key = prev.key;
    }
    if (op === "verify") {
      const data = await models({ config, key }, AbortSignal.timeout(15000));
      const list = Array.isArray(data) ? data : (data.data ?? data.models);
      if (!Array.isArray(list)) throw Error("catalog");
      const ids = list.map((m) => String(m?.id ?? m?.model_id ?? m?.name ?? m));
      const native = new Set(ids.map(nativeId));
      return supported(config.protocol).filter((model) => {
        const id = mappedId(config, model);
        return id === undefined ? native.has(model) : ids.includes(id);
      });
    }
    const row = { id: config.id, config, secret: this.seal(key, binding(config)) };
    await this.db.write(async (tx) => {
      await tx.insert(providers).values(row).onConflictDoUpdate({ target: providers.id, set: row });
    });
    return config.models;
  }
}
export function binding(p: Provider) {
  return JSON.stringify([p.id, p.base, p.auth, p.protocol]);
}
