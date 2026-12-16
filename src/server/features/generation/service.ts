import { setTimeout as delay } from "node:timers/promises";
import { desc, eq } from "drizzle-orm";
import {
  active,
  currentProvider,
  type Input,
  type Job,
  requestSchema,
} from "../../../shared/schemas/generation.js";
import { jobs, providers } from "../../db/schema.js";
import { prepare, project } from "./canvas.js";
import { type Reference, submit, tasks } from "./drivers.js";
import { binding, type Providers } from "./providers.js";
import { type Credentials, call, download, Rejected } from "./transport.js";

export class Generation {
  private controllers = new Map<string, AbortController>();
  private stopped = false;
  constructor(
    readonly catalog: Providers,
    private retrieve = download,
    private interval = 3000,
  ) {}
  get db() {
    return this.catalog.db;
  }
  history(limit = 100) {
    return this.db.read(async (tx) =>
      (
        await tx.select({ data: jobs.data }).from(jobs).orderBy(desc(jobs.created)).limit(limit)
      ).map((row) => row.data),
    );
  }
  get(id: string) {
    return this.db.read((tx) => tx.select().from(jobs).where(eq(jobs.id, id)).get());
  }
  async wait(id: string, signal: AbortSignal, seconds = 45) {
    const end = Date.now() + seconds * 1000;
    while (true) {
      const job = (await this.get(id))?.data;
      if (!job || !active(job) || Date.now() >= end) return job;
      await delay(300, undefined, { signal });
    }
  }
  async start(raw: Input) {
    const input = requestSchema.parse(raw);
    const result = await this.db.write(async (tx) => {
      const prior = await tx.select().from(jobs).where(eq(jobs.id, input.id)).get();
      if (prior) return { job: prior.data };
      const p = await tx.select().from(providers).where(eq(providers.id, input.providerId)).get();
      if (!p || !currentProvider(p.config).models.includes(input.model)) throw Error("unsupported");
      const creds = { config: p.config, key: this.catalog.open(p.secret, binding(p.config)) };
      const { job, refs } = await prepare(tx, input);
      await tx.insert(jobs).values({ id: input.id, created: job.created, data: job });
      return { job, refs, creds };
    });
    if (result.creds) this.launch(result.job, result.creds, result.refs);
    return result.job;
  }
  private change(j: Job, patch: Partial<Job>, bytes?: Buffer, url?: string) {
    return this.db.write(async (tx) => {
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
  }
  async recover() {
    for (const j of await this.history(-1)) {
      if (j.status === "submitting") await this.change(j, { status: "unknown" });
      else if (active(j)) this.launch(j);
    }
  }
  dispose() {
    this.stopped = true;
    for (const c of this.controllers.values()) c.abort();
  }
  async action(id: string, op: "cancel" | "download" | "resume") {
    const row = await this.get(id);
    if (!row) return false;
    const j = row.data;
    if (op === "cancel" && active(j)) {
      if (!(await this.change(j, { status: "cancelled" }))) return false;
      this.controllers.get(id)?.abort();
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
  private launch(j: Job, c?: Credentials, refs?: Reference[]) {
    if (this.stopped || this.controllers.has(j.id)) return;
    const ctrl = new AbortController();
    this.controllers.set(j.id, ctrl);
    void this.run(j, ctrl.signal, c, refs)
      .catch(() => {})
      .finally(() => this.controllers.delete(j.id));
  }
  private async run(initial: Job, signal: AbortSignal, c?: Credentials, refs: Reference[] = []) {
    let j = initial;
    const timed = (ms: number) => AbortSignal.any([signal, AbortSignal.timeout(ms)]);
    const move = async (patch: Partial<Job>, bytes?: Buffer, url?: string) => {
      if (signal.aborted || !(await this.change(j, patch, bytes, url))) throw Error("stale");
      j = { ...j, ...patch };
    };
    try {
      if (j.status === "submitting" && c) {
        const result = await submit(c, j, refs, timed(300000));
        if (result.bytes) return await move({ status: "succeeded" }, result.bytes);
        if (result.remote) await move({ status: "running", remote: result.remote });
        else if (result.url) await move({ status: "downloading" }, undefined, result.url);
        else throw Error("result");
      }
      if (j.status === "running") {
        const credentials = c ?? (await this.catalog.lookup(j.providerId));
        if (credentials.config.protocol !== "Ark") throw Error("provider changed");
        let failures = 0;
        const deadline = Date.now() + 3600000;
        while (Date.now() < deadline) {
          signal.throwIfAborted();
          let data: Awaited<ReturnType<typeof call>>;
          try {
            data = await call(credentials, tasks + "/" + j.remote, timed(30000));
            failures = 0;
          } catch (e) {
            if (++failures >= 5) throw e;
            await delay(this.interval * failures, undefined, { signal });
            continue;
          }
          if (data.status === "succeeded") {
            const url = data.content?.video_url;
            if (typeof url !== "string" || !url || url.length > 8192) throw Error("url");
            await move({ status: "downloading" }, undefined, url);
            break;
          }
          if (["failed", "expired", "cancelled", "canceled"].includes(data.status))
            return await move({
              status: data.status.startsWith("cancel") ? "cancelled" : "failed",
            });
          if (Number.isFinite(data.progress) && data.progress !== j.progress)
            await move({ progress: Math.min(100, Math.max(0, data.progress)) });
          await delay(this.interval, undefined, { signal });
        }
      }
      if (j.status !== "downloading") throw Error("timeout");
      const row = await this.get(j.id);
      if (!row?.download) throw Error("url");
      const bytes = await this.retrieve(this.catalog.open(row.download, j.id), timed(120000));
      await move({ status: "succeeded" }, bytes);
    } catch (e) {
      if (signal.aborted) return;
      if (j.status === "downloading") await move({ status: "retry" });
      else if (j.status === "submitting" && e instanceof Rejected)
        await move({ status: "failed", http: e.status });
      else await move({ status: "unknown" });
    }
  }
}
