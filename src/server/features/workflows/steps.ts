import { eq } from "drizzle-orm";
import type { BoardDocument, BoardNode, JsonValue } from "pixiboardjs/core";
import type { Addition, Change } from "../../../shared/schemas/flow-tool.js";
import { currentProvider } from "../../../shared/schemas/generation.js";
import { nativeId } from "../../../shared/schemas/image-models.js";
import { flowDraft } from "../../../shared/schemas/workflow.js";
import { assetItems, jobs, providers } from "../../db/schema.js";
import { type AssetTransaction, assetRecord } from "../assets/storage.js";
import { reject } from "./compile.js";

async function target(tx: AssetTransaction, connectionId: string, model: string) {
  const provider = await tx
    .select({ config: providers.config })
    .from(providers)
    .where(eq(providers.id, connectionId))
    .get();
  const name = nativeId(model);
  if (!provider || !currentProvider(provider.config).models.includes(name)) reject("provider");
  return connectionId + "/" + name;
}
export async function append(
  tx: AssetTransaction,
  doc: BoardDocument,
  frame: BoardNode,
  id: string,
  step: Addition,
  x: number,
) {
  const type = step.kind === "generate" ? "processing" : step.kind;
  const node: BoardNode = {
    id,
    type,
    parentId: frame.id,
    typeVersion: 1,
    x,
    y: frame.y + 72,
    width: 320,
    height: 220,
    zIndex: Math.max(1, frame.zIndex + 1),
    rotation: 0,
    name: step.name ?? step.ref,
    props: {},
  };
  if (step.kind === "image") {
    const original = doc.nodes.find((n) => n.id === step.fromNodeId && n.type === "image");
    const assetId = step.assetId ?? original?.assetRefs?.primary?.assetId;
    if (!assetId) reject("image");
    const asset = await tx.select().from(assetItems).where(eq(assetItems.id, assetId)).get();
    if (asset?.kind !== "image") reject("image");
    if (!doc.assets.some((a) => a.id === asset.id)) doc.assets.push(assetRecord(asset));
    node.assetRefs = { primary: { assetId, variant: "original" } };
    node.props = { name: asset.name, mimeType: asset.mime, size: asset.size };
    node.fit = "contain";
  } else if (step.kind === "text")
    node.props = { text: step.text, variant: "note", tone: "yellow", autoFit: true };
  else if (step.kind === "llm")
    node.props = {
      prompt: step.prompt,
      outputFormat: step.outputFormat,
      status: "idle",
      output: "",
    };
  else
    node.props = {
      status: "idle",
      draft: {
        target: await target(tx, step.connectionId, step.model),
        intent: step.intent,
        options: step.params,
      },
    };
  doc.nodes.push(node);
}
export async function modify(
  tx: AssetTransaction,
  canvasId: string,
  node: BoardNode,
  patch: Change,
) {
  const {
    id,
    name,
    text,
    prompt,
    outputFormat,
    connectionId,
    model,
    intent,
    params,
    primaryAssetId,
  } = patch;
  const props = node.props as Record<string, JsonValue>;
  if (node.locked) reject("locked");
  if (name) node.name = name;
  if (text !== undefined) {
    if (node.type !== "text") reject("text");
    props.text = text;
  }
  if (prompt !== undefined || outputFormat) {
    if (node.type !== "llm") reject("llm");
    if (prompt !== undefined) props.prompt = prompt;
    if (outputFormat) props.outputFormat = outputFormat;
  }
  if (connectionId || model || intent !== undefined || params) {
    if (node.type !== "processing") reject("generation");
    const draft = flowDraft.partial().parse(props.draft ?? {});
    const [provider, old] = draft.target?.split("/") ?? [];
    const selected = connectionId ?? provider,
      next = model ?? old;
    if (!selected || !next) reject("provider");
    props.draft = {
      target: await target(tx, selected, next),
      intent: intent ?? draft.intent ?? "",
      options: params ?? (model ? {} : (draft.options ?? {})),
    };
  }
  if (primaryAssetId) {
    if (
      node.type !== "processing" ||
      props.status !== "succeeded" ||
      typeof props.generationId !== "string"
    )
      reject("result");
    const job = (await tx.select().from(jobs).where(eq(jobs.id, props.generationId)).get())?.data;
    if (
      job?.status !== "succeeded" ||
      job.nodeId !== id ||
      job.canvasId !== canvasId ||
      job.flow?.frameId !== node.parentId ||
      !job.assetIds?.includes(primaryAssetId)
    )
      reject("result");
    node.assetRefs = {
      ...node.assetRefs,
      primary: { assetId: primaryAssetId, variant: "original" },
      preview: { assetId: primaryAssetId, variant: "preview" },
    };
  }
}
