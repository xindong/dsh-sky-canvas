import { eq } from "drizzle-orm";
import type { BoardDocument, BoardNode, JsonValue } from "pixiboardjs/core";
import { FRAME_CONTAINER_PADDING as pad } from "../../../shared/board/node-types.js";
import type { Addition, Change } from "../../../shared/schemas/flow-tool.js";
import { currentProvider } from "../../../shared/schemas/generation.js";
import { nativeId } from "../../../shared/schemas/image-models.js";
import { flowDraft } from "../../../shared/schemas/workflow.js";
import { assetItems, jobs, providers } from "../../db/schema.js";
import { type AssetTransaction, assetRecord } from "../assets/storage.js";
import { reject } from "./compile.js";
import { resolveStepPlaybooks } from "./step-playbooks.js";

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
    y: frame.y + pad.top,
    width: type === "processing" ? 320 : 280,
    height: type === "processing" ? 240 : 180,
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
  } else if (step.kind === "text") {
    node.props = {
      text: step.text ?? step.content ?? "",
      variant: "note",
      tone: "yellow",
      autoFit: true,
    };
  } else if (step.kind === "llm") {
    const pbs = await resolveStepPlaybooks(tx, step.playbookIds);
    node.props = {
      prompt: step.prompt,
      outputFormat: step.outputFormat,
      ...(pbs.length ? { playbookIds: pbs.map((p) => p.id) } : {}),
      status: "idle",
      output: "",
    };
  } else {
    const pbs = await resolveStepPlaybooks(tx, step.playbookIds);
    node.props = {
      status: "idle",
      draft: {
        target: await target(tx, step.connectionId, step.model),
        intent: step.intent,
        options: step.params,
        ...(pbs.length ? { playbookIds: pbs.map((p) => p.id) } : {}),
      },
    };
  }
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
    content,
    prompt,
    outputFormat,
    playbookIds,
    connectionId,
    model,
    intent,
    params,
    primaryAssetId,
    coverIndex,
  } = patch;
  const props = node.props as Record<string, JsonValue>;
  if (node.locked) reject("locked");
  if (name) node.name = name;
  const noteText = text ?? content;
  if (noteText !== undefined) {
    if (node.type !== "text") reject("text");
    props.text = noteText;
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
      ...(draft.playbookIds?.length ? { playbookIds: draft.playbookIds } : {}),
    };
  }
  if (playbookIds !== undefined) {
    const pbs = await resolveStepPlaybooks(tx, playbookIds);
    const cleanIds = pbs.map((p) => p.id);
    if (node.type === "llm") {
      if (cleanIds.length) props.playbookIds = cleanIds;
      else delete props.playbookIds;
    } else if (node.type === "processing") {
      const draft = (props.draft ?? {}) as Record<string, JsonValue>;
      if (cleanIds.length) props.draft = { ...draft, playbookIds: cleanIds };
      else {
        const { playbookIds: _drop, ...rest } = draft;
        props.draft = rest;
      }
    } else reject("playbook");
  }
  if (primaryAssetId || coverIndex !== undefined) {
    if (
      node.type !== "processing" ||
      props.status !== "succeeded" ||
      typeof props.generationId !== "string"
    )
      reject("result");
    const job = (await tx.select().from(jobs).where(eq(jobs.id, props.generationId)).get())?.data;
    const chosenAsset =
      primaryAssetId ?? (coverIndex !== undefined ? job?.assetIds?.[coverIndex] : undefined);
    if (
      job?.status !== "succeeded" ||
      job.nodeId !== id ||
      job.canvasId !== canvasId ||
      job.flow?.frameId !== node.parentId ||
      !chosenAsset ||
      !job.assetIds?.includes(chosenAsset)
    )
      reject("result");
    node.assetRefs = {
      ...node.assetRefs,
      primary: { assetId: chosenAsset, variant: "original" },
      preview: { assetId: chosenAsset, variant: "preview" },
    };
    props.coverIndex = job.assetIds.indexOf(chosenAsset);
  }
}
