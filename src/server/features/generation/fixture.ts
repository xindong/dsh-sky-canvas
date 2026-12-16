import { afterEach, expect } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import { createLlmClient } from "@miragari/aigc-router";

import { type Protocol, type Provider, protocols } from "../../../shared/schemas/generation.js";
import { createDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";
import { createApp } from "../../index.js";

import type { Compiler } from "./compile.js";
import { Providers } from "./providers.js";
import { Generation } from "./service.js";

export const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZIfsAAAAASUVORK5CYII=";
export const key = "dummy-example-key";
export const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn();
});
/** A stand-in for the DSH model: records what it was asked and answers with fixed parameters. */
export function compilerModel(reply: unknown = { status: "ready", input: {} }) {
  const asked: string[] = [];
  const llm = createLlmClient("test", async ({ prompt }) => {
    asked.push(prompt);
    return JSON.stringify(reply);
  });
  return { asked, compiler: async () => llm };
}
export async function setup(protocol: Protocol = "OpenAI", compiler?: Compiler) {
  const requests: Request[] = [];
  let response = (req: Request) =>
    Response.json(
      new URL(req.url).pathname === "/models"
        ? {
            data: [
              { id: "gpt-image-2.6-flare" },
              { id: "gpt-image-1" },
              { id: "gpt-image-1.5" },
              { id: "chat" },
            ],
          }
        : { data: [{ b64_json: png }] },
    );
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      requests.push(
        new Request(req.url, {
          method: req.method,
          headers: req.headers,
          body: req.method === "POST" ? await req.text() : undefined,
        }),
      );
      return response(req);
    },
  });
  const db = await createDatabase(":memory:");
  const catalog = new Providers(db, randomBytes(32));
  const service = new Generation(
    catalog,
    async () => {
      throw Error("offline");
    },
    10,
    compiler,
  );
  cleanup.push(() => {
    service.dispose();
    server.stop(true);
    db.close();
  });
  const app = createApp({ database: db, generation: service });
  const api = (path: string, body?: unknown) =>
    app.request(
      "/sky-canvas/api/generation/" + path,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
  const preset = protocols[protocol];
  const config: Provider = {
    id: randomUUID(),
    name: "mock",
    protocol,
    base: server.url.origin,
    auth: preset.auth,
    models: [...preset.models],
  };
  expect((await api("providers", { config, key, op: "save" })).status).toBe(200);
  await db.write(async (tx) => {
    for (const id of ["a", "b"])
      await tx
        .insert(canvases)
        .values({ id, name: id, nameKey: id, createdAt: "now", updatedAt: "now" });
  });
  const input = {
    id: randomUUID(),
    providerId: config.id,
    canvasId: "a",
    model: config.models[0],
    prompt: "test",
    params: {},
    sources: [],
  };
  const wait = (id: string) => service.wait(id, AbortSignal.timeout(2500));
  return {
    service,
    requests,
    api,
    config,
    input,
    wait,
    respond: (fn: typeof response) => {
      response = fn;
    },
  };
}
