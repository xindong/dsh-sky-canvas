import { setTimeout as delay } from "node:timers/promises";
import { eq } from "drizzle-orm";
import {
  active,
  currentProvider,
  type GenerationInput,
  generationSchema,
  type Job,
} from "../../../shared/schemas/generation.js";
import { jobs, providers } from "../../db/schema.js";
import { repairCancellation } from "../workflows/cancel.js";
import { prepare, project } from "./canvas.js";
import { CompileError, type Compiler, compile } from "./compile.js";
import type { Reference } from "./drivers.js";
import { follow, submit } from "./executor.js";
import { checkPrior, readOutputs } from "./flow.js";
import { binding, type Providers } from "./providers.js";
import { type Credentials, download, Rejected } from "./transport.js";
import { JobUpdates, jobHistory } from "./updates.js";
export class Generation {
  private updates = new JobUpdates();
  private controllers = new Map<string, AbortController>();
  private stopped = false;
  constructor(
    readonly catalog: Providers,
    private retrieve = download,
    private interval = 3000,
    private compiler: Compiler = async () => undefined,
  ) {}
  get db() {
    return this.catalog.db;
  }
  history(limit = 100) {
    return jobHistory(this.db, limit);
  }
  get(id: string) {
    return this.db.read((tx) => tx.select().from(jobs).where(eq(jobs.id, id)).get());
  }
  poll(ids: string[], signal: AbortSignal, seconds: number) {
    return this.updates.poll(this.db, ids, signal, seconds);
  }
  async wait(id: string, signal: AbortSignal, seconds = 45) {
    return (await this.poll([id], signal, seconds))[0];
  }
  async start(raw: GenerationInput, sessionId?: string, flow?: Job["flow"]) {
    const input = generationSchema.parse(raw);
    const result = await this.db.write(async (tx) => {
      const prior = await tx.select().from(jobs).where(eq(jobs.id, input.id)).get();
      if (prior && flow) checkPrior(prior.data, input, flow);
      if (prior) return { job: prior.data };
      const p = await tx.select().from(providers).where(eq(providers.id, input.providerId)).get();
      if (!p || !currentProvider(p.config).models.includes(input.model)) throw Error("unsupported");
      const creds = { config: p.config, key: this.catalog.open(p.secret, binding(p.config)) };
      const { job, refs } = await prepare(tx, input, flow, p);
      await tx.insert(jobs).values({ id: input.id, created: job.created, data: job });
      return { job, refs, creds };
    });
    if (result.creds) this.launch(result.job, result.creds, result.refs, sessionId);
    return result.job;
  }
  private async change(j: Job, patch: Partial<Job>, bytes?: Buffer | Buffer[], url?: string) {
    const changed = await this.db.write(async (tx) => {
      const row = await tx.select().from(jobs).where(eq(jobs.id, j.id)).get();
      if (!row || row.data.status !== j.status || this.stopped) return false;
      const data = { ...row.data, ...patch };
      if (data.status !== j.status) await project(tx, data, bytes);
      const sealed = url
        ? this.catalog.seal(url, j.id)
        : ["downloading", "retry"].includes(data.status)
          ? row.download
          : null;
      await tx.update(jobs).set({ data, download: sealed }).where(eq(jobs.id, j.id));
      return true;
    });
    if (changed) this.updates.notify(j.id);
    return changed;
  }
  async recover() {
    for (const j of await this.history(-1)) {
      if (j.flow && active(j) && (await this.db.write((tx) => repairCancellation(tx, j)))) continue;
      if (j.status === "submitting") await this.change(j, { status: "unknown" });
      else if (active(j)) this.launch(j);
    }
  }
  stopCancelled(id: string) {
    this.controllers.get(id)?.abort();
    this.updates.notify(id);
  }
  dispose() {
    this.stopped = true;
    this.updates.close();
    for (const c of this.controllers.values()) c.abort();
  }
  async action(id: string, op: "cancel" | "download" | "resume") {
    const row = await this.get(id);
    if (!row) return false;
    const j = row.data;
    if (op === "cancel" && active(j)) {
      if (!(await this.change(j, { status: "cancelled" }))) return false;
      this.stopCancelled(id);
      return true;
    }
    if (this.controllers.has(id)) return false;
    if (op === "download" && j.status === "retry" && row.download) {
      if (!(await this.change(j, { status: "downloading" }))) return false;
      this.launch({ ...j, status: "downloading" });
      return true;
    }
    if (op === "resume" && j.status === "unknown" && j.remote) {
      if (!(await this.change(j, { status: "running" }))) return false;
      this.launch({ ...j, status: "running" });
      return true;
    }
    return false;
  }
  private launch(j: Job, c?: Credentials, refs?: Reference[], sessionId?: string) {
    if (this.stopped || this.controllers.has(j.id)) return;
    const ctrl = new AbortController();
    this.controllers.set(j.id, ctrl);
    void this.run(j, ctrl.signal, c, refs, sessionId)
      .catch(() => {})
      .finally(() => this.controllers.delete(j.id));
  }
  private async run(
    initial: Job,
    signal: AbortSignal,
    c?: Credentials,
    refs: Reference[] = [],
    sessionId?: string,
  ) {
    let j = initial;
    const timed = (ms: number) => AbortSignal.any([signal, AbortSignal.timeout(ms)]);
    const move = async (patch: Partial<Job>, bytes?: Buffer | Buffer[], url?: string) => {
      if (signal.aborted || !(await this.change(j, patch, bytes, url))) throw Error("stale");
      j = { ...j, ...patch };
    };
    try {
      if (j.status === "submitting" && c) {
        const llm = await this.compiler(j.canvasId, sessionId, j.flow?.model).catch(() => {
          throw new CompileError("参数编译模型不可用");
        });
        const params = await compile(llm, j, refs.length, timed(120000)).catch((e) => {
          // Nothing has been sent to the vendor yet, so this is a plain, repeatable failure.
          throw e instanceof CompileError ? e : new CompileError("参数编译失败，请重试");
        });
        await move({ compiled: params });
        signal.throwIfAborted();
        const result = await submit(c, j, refs, params, timed(300000));
        if (result.bytes) return await move({ status: "succeeded" }, result.bytes);
        if (result.remote) await move({ status: "running", remote: result.remote });
        else if (result.url) await move({ status: "downloading" }, undefined, result.url);
        else throw Error("result");
      }
      if (j.status === "running") {
        const credentials = c ?? (await this.catalog.lookup(j.providerId));
        if (credentials.config.protocol !== "Ark") throw Error("provider changed");
        const tracked = await follow(credentials, j, signal);
        try {
          const deadline = Date.now() + 3600000;
          while (Date.now() < deadline) {
            signal.throwIfAborted();
            const task = await tracked.poll();
            if (task.status === "succeeded") {
              const url = (task.result as { video_url?: unknown } | undefined)?.video_url;
              if (typeof url !== "string" || !url || url.length > 8192) throw Error("url");
              await move({ status: "downloading" }, undefined, url);
              break;
            }
            if (task.status === "failed" || task.status === "cancelled")
              return await move({ status: task.status });
            if (task.status === "unknown") throw Error("uncertain");
            const progress = Math.round(Math.min(1, Math.max(0, task.progress ?? 0)) * 100);
            if (progress && progress !== j.progress) await move({ progress });
            await delay(this.interval, undefined, { signal });
          }
        } finally {
          tracked.stop();
        }
      }
      if (j.status !== "downloading") throw Error("timeout");
      const row = await this.get(j.id);
      if (!row?.download) throw Error("url");
      const bytes = await readOutputs(
        this.catalog.open(row.download, j.id),
        this.retrieve,
        timed(120000),
        !!j.flow,
      );
      await move({ status: "succeeded" }, bytes);
    } catch (e) {
      if (signal.aborted) return;
      if (j.status === "downloading") await move({ status: "retry" });
      else if (j.status === "submitting" && e instanceof CompileError)
        await move({ status: "failed", error: e.message.slice(0, 300) });
      else if (j.status === "submitting" && e instanceof Rejected)
        await move({ status: "failed", http: e.status });
      else await move({ status: "unknown" });
    }
  }
}
