import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  flowConfirmation,
  flowScope,
  type Run,
  type Scope,
} from "../../../shared/schemas/workflow.js";
import { workflowRuns } from "../../db/schema.js";
import type { Generation } from "../generation/service.js";
import { cancelStep } from "./cancel.js";
import { hash, reject } from "./compile.js";
import { execute, type Language, next } from "./execute.js";
import { plan, projectText, record, save } from "./store.js";

type Actor = { sessionId: string; canvasId: string; signal: AbortSignal };
export class Workflows {
  private previews = new Map<
    string,
    { scope: Scope; expires: number; signature: string; owner?: string }
  >();
  private workers = new Map<string, AbortController>();
  private stopped = false;
  constructor(
    readonly generation: Generation,
    readonly language: Language,
    private now = Date.now,
  ) {}
  get db() {
    return this.generation.db;
  }
  async preview(raw: unknown, actor?: Actor) {
    const scope = flowScope.parse(raw);
    if (actor && actor.canvasId !== scope.canvasId) reject("scope");
    const expires = this.now() + 300000;
    const id = randomUUID();
    const value = await this.db.write((tx) =>
      plan(tx, scope, id, expires, this.language.current(scope.canvasId, actor?.sessionId)),
    );
    for (const [key, p] of this.previews)
      if (p.expires < this.now() || this.previews.size >= 128) this.previews.delete(key);
    this.previews.set(id, {
      scope,
      expires,
      owner: actor ? hash(actor.sessionId) : undefined,
      signature: value.signature,
    });
    return value;
  }
  async confirm(raw: unknown, actor?: Actor) {
    const owner = actor ? hash(actor.sessionId) : undefined;
    const { id, signature } = flowConfirmation.parse(raw);
    const run = await this.db.write(async (tx) => {
      const prior = (await record(tx, id))?.data;
      if (prior) {
        if (prior.owner !== owner || (actor && prior.canvasId !== actor.canvasId)) reject("scope");
        if (prior.signature !== signature) reject("signature");
        return prior;
      }
      const ticket = this.previews.get(id);
      if (!ticket || ticket.expires <= this.now() || this.stopped) reject("expired");
      if (ticket.owner !== owner || (actor && ticket.scope.canvasId !== actor.canvasId))
        reject("scope");
      if (ticket.signature !== signature) reject("signature");
      const { scope, expires } = ticket;
      const current = await plan(
        tx,
        scope,
        id,
        expires,
        this.language.current(scope.canvasId, actor?.sessionId),
      );
      if (current.signature !== signature) reject("stale");
      actor?.signal.throwIfAborted();
      const value: Run = { ...current, owner, status: "running", created: this.now() };
      await save(tx, value);
      actor?.signal.throwIfAborted();
      return value;
    });
    this.previews.delete(id);
    if (run.status === "running") this.launch(id);
    return run;
  }
  get(id: string) {
    return this.db.read(async (tx) => (await record(tx, id))?.data);
  }
  history(canvasId: string, framesOnly = false) {
    return this.db.read(async (tx) =>
      (
        await tx
          .select()
          .from(workflowRuns)
          .where(
            and(
              eq(workflowRuns.canvasId, canvasId),
              framesOnly ? sql`json_extract(${workflowRuns.data}, '$.nodeId') is null` : undefined,
            ),
          )
          .orderBy(
            sql`case when ${workflowRuns.status} = 'running' then 0 else 1 end`,
            desc(workflowRuns.created),
            sql`rowid desc`,
          )
          .limit(100)
      ).map((r) => r.data),
    );
  }
  async recover() {
    const pending = await this.db.read((tx) =>
      tx.select().from(workflowRuns).where(eq(workflowRuns.status, "running")),
    );
    for (const row of pending) this.launch(row.id);
  }
  dispose() {
    this.stopped = true;
    this.previews.clear();
    for (const ctrl of this.workers.values()) ctrl.abort();
  }
  async cancel(id: string) {
    const result = await this.db.write(async (tx) => {
      const run = (await record(tx, id))?.data;
      if (!run) reject("missing");
      if (run.status !== "running") return { run };
      const active = run.steps.find((s) => s.state === "running");
      run.status = "cancelled";
      for (const step of run.steps)
        if (["pending", "running"].includes(step.state)) step.state = "cancelled";
      if (active?.type === "llm") await projectText(tx, run, active);
      const job = active?.jobId && (await cancelStep(tx, run.id, active.jobId));
      await save(tx, run);
      return { run, job };
    });
    this.workers.get(id)?.abort();
    if (result.job) this.generation.stopCancelled(result.job);
    return result.run;
  }
  private launch(id: string) {
    if (this.stopped || this.workers.has(id)) return;
    const ctrl = new AbortController();
    this.workers.set(id, ctrl);
    void this.drive(id, ctrl.signal)
      .catch(async () => {
        if (ctrl.signal.aborted) return;
        await this.db.write(async (tx) => {
          const run = (await record(tx, id))?.data;
          if (!run || run.status !== "running") return;
          run.status = "failed";
          for (const step of run.steps) {
            if (step.state === "running") {
              step.state = "unknown";
              run.status = "unknown";
            }
            if (step.state === "pending") step.state = "blocked";
          }
          await save(tx, run);
        });
      })
      .catch(() => console.error("Workflow state unavailable"))
      .finally(() => this.workers.delete(id));
  }
  private async drive(id: string, signal: AbortSignal) {
    while (!signal.aborted) {
      const work = await this.db.write((tx) => next(tx, id));
      if (!work) return;
      const { step } = work;
      try {
        await execute(this.generation, this.language, work, signal);
      } catch {
        if (signal.aborted) return;
        const job = step.jobId ? await this.generation.get(step.jobId) : undefined;
        step.state = job || step.type === "llm" ? "unknown" : "failed";
      }
      if (signal.aborted) return;
      await this.db.write(async (tx) => {
        const run = (await record(tx, id))?.data;
        if (!run || run.status !== "running" || signal.aborted) return;
        const item = run.steps.find((s) => s.id === step.id);
        if (!item || item.state !== "running") reject("conflict");
        Object.assign(item, step);
        if (step.type === "llm") await projectText(tx, run, step);
        await save(tx, run);
      });
    }
  }
}
