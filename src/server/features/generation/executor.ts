// Requests go through the official executor. Job state, billing safety and recovery stay with us.
import {
  type CapabilityDef,
  createExecutor,
  MemoryStore,
  type Task,
} from "@miragari/async-exec/core";
import type { Job } from "../../../shared/schemas/generation.js";
import { definition } from "../../../shared/schemas/model-spec.js";
import { type Params, scenario } from "./compile.js";
import { media, type Reference, request } from "./drivers.js";
import { authHeaders, type Credentials, guardedFetch, Rejected } from "./transport.js";

async function open({ config, key }: Credentials, def: CapabilityDef, signal: AbortSignal) {
  const store = new MemoryStore();
  // ElevenLabs definitions append /v1 themselves.
  const base = config.protocol === "ElevenLabs" ? config.base.replace(/\/v1$/, "") : config.base;
  const executor = await createExecutor(
    {
      store,
      mode: "stateless",
      secrets: () => key,
      config: { BASE_URL: base },
      fetch: guardedFetch(signal),
      validateUrl: (url) => {
        if (url.origin !== new URL(config.base).origin) throw Error("origin");
      },
      transformRequest: (req) => ({ ...req, headers: authHeaders(req.headers, config.auth, key) }),
    },
    // One submit per job: a second attempt could be billed twice.
    [{ ...def, policy: { ...def.policy, maxSubmitAttempts: 1 } }],
  );
  return { store, executor };
}
function remoteId(value: unknown, key: string) {
  if (typeof value !== "string" || !/^[\w-]{1,200}$/.test(value) || value.includes(key))
    throw Error("missing task");
  return value;
}
export async function submit(
  c: Credentials,
  j: Job,
  refs: Reference[],
  params: Params,
  signal: AbortSignal,
): Promise<{ url?: string; bytes?: Buffer; remote?: string }> {
  const def = definition(j.model);
  const { input } = request(j, refs, params);
  const step = scenario(j, refs.length);
  const { executor } = await open(c, def, signal);
  try {
    const task = await executor.submitNow(step ? def.id + "#" + step : def.id, input);
    if (task.status === "running") return { remote: remoteId(task.remoteId, c.key) };
    if (task.status === "succeeded") {
      const found = media(j.model, task.result);
      if (found) return found;
      // Gemini answers 200 without a picture when its safety filter blocks the request.
      if (def.id.startsWith("image.gemini-")) throw new Rejected(422);
    }
    // Only a refusal the vendor did not act on is safe to report as failed.
    if (task.status === "failed" && task.error?.acceptedByUpstream === false)
      throw new Rejected(task.error.httpStatus ?? 400);
    throw Error("uncertain");
  } finally {
    executor.stop();
  }
}
/** Follows a task the vendor already accepted, including one from before a restart. */
export async function follow(c: Credentials, j: Job, signal: AbortSignal) {
  const def = definition(j.model);
  const { store, executor } = await open(c, def, signal);
  const now = Date.now();
  await store.insert({
    id: j.id,
    capabilityId: def.id,
    scenario: "text",
    capabilityVersion: def.version ?? "1",
    capabilitySnapshot: def,
    status: "running",
    submitting: false,
    input: {},
    remoteId: j.remote,
    submitAttempts: 1,
    pollCount: 0,
    pollFailures: 0,
    createdAt: now,
    startedAt: now,
    updatedAt: now,
    deadlineAt: now + 3600000,
  });
  return {
    async poll(): Promise<Task> {
      const task = await executor.pollOnce(j.id, { force: true });
      if (!task) throw Error("task");
      return task;
    },
    stop: () => executor.stop(),
  };
}
