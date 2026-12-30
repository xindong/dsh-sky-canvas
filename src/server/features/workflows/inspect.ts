import { eq } from "drizzle-orm";
import type { BoardDocument } from "pixiboardjs/core";
import { frameLinks } from "../../../shared/board/flow-links.js";
import { readFlows } from "../../../shared/schemas/flow-tool.js";
import type { CanvasDatabase } from "../../db/index.js";
import { workflowTemplates } from "../../db/schema.js";
import { Templates } from "./templates.js";

export async function inspectFlows(db: CanvasDatabase, raw: unknown) {
  const { id, query } = readFlows.parse(raw);
  if (id) {
    const item = await db.read((tx) =>
      tx.select().from(workflowTemplates).where(eq(workflowTemplates.id, id)).get(),
    );
    if (!item) throw Error("missing_template");
    return { type: "flows", item };
  }
  const list = await new Templates(db).list();
  return {
    type: "flows",
    items: list.filter((t) => !query || t.name.toLowerCase().includes(query.toLowerCase())),
  };
}
type Info = { id: string; [key: string]: unknown };
type Result = { type: string; nodes?: Info[]; connections?: Info[] };
export function enrich(doc: BoardDocument, result: unknown) {
  const data = result as Result;
  if (!["nodes", "map"].includes(data.type)) return result;
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const children = new Map<string, string[]>();
  for (const n of doc.nodes)
    if (n.parentId) {
      const list = children.get(n.parentId) ?? [];
      list.push(n.id);
      children.set(n.parentId, list);
    }
  const incoming = new Map<string, string[]>();
  for (const e of frameLinks(doc)) {
    const list = incoming.get(e.target) ?? [];
    list.push(e.source);
    incoming.set(e.target, list);
  }
  if (data.type === "map") {
    const frames = doc.nodes.filter((n) => n.type === "frame");
    const flows = frames.slice(0, 64).map((frame) => ({
      frameId: frame.id,
      name: frame.name,
      children:
        children
          .get(frame.id)
          ?.slice(0, 64)
          .map((id) => {
            const node = byId.get(id);
            const p = node?.props as { status?: string; draft?: { target?: string } } | undefined;
            return {
              id,
              type: node?.type,
              state: p?.status,
              target: p?.draft?.target,
              from: incoming.get(id) ?? [],
            };
          }) ?? [],
    }));
    return { ...data, flows, flowsTruncated: frames.length > flows.length };
  }
  return {
    ...data,
    nodes: data.nodes?.map((n) => ({
      ...n,
      parentId: byId.get(n.id)?.parentId,
      children: children.get(n.id),
    })),
    connections: data.connections?.map((c) => ({
      ...c,
      ...(typeof c.to === "string" &&
      typeof c.from === "string" &&
      incoming.get(c.to)?.includes(c.from)
        ? { kind: "data" }
        : {}),
    })),
  };
}
