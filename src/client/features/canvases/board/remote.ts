import type { PixiBoard } from "pixiboardjs";
import type { BoardDocument } from "pixiboardjs/core";

type Node = BoardDocument["nodes"][number];
type Metadata = NonNullable<BoardDocument["metadata"]>;

/** Key-order independent, so server JSON and SDK JSON compare equal. */
export function stable(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  );
}

/**
 * Apply another writer's changes node by node, like Cindy's board.delta: the transaction is
 * origin "remote" and outside undo history, so the renderer animates added and removed nodes,
 * the selection and viewport stay put, and nothing is echoed back as a local edit.
 * Returns false when a safe incremental apply is impossible (asset records changed, a node
 * changed type); the caller then reloads the whole document.
 */
export function applyRemote(board: PixiBoard, remote: BoardDocument): boolean {
  const local = board.document.toJSON();
  if (stable(local.assets ?? []) !== stable(remote.assets ?? [])) return false;
  const before = new Map<string, Node>(local.nodes.map((node) => [node.id, node]));
  const after = new Map<string, Node>(remote.nodes.map((node) => [node.id, node]));
  for (const [id, node] of after) {
    const old = before.get(id);
    if (old && (old.type !== node.type || old.parentId !== node.parentId)) return false;
    if (!old && node.parentId && !before.has(node.parentId)) return false;
  }
  const metadata = (document: BoardDocument) => (document.metadata ?? {}) as Metadata;
  const patch: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(metadata(local)), ...Object.keys(metadata(remote))])) {
    if (stable(metadata(local)[key]) !== stable(metadata(remote)[key]))
      patch[key] = metadata(remote)[key];
  }
  board.transaction(
    "Remote changes",
    () => {
      for (const id of before.keys()) if (!after.has(id)) board.nodes.remove(id);
      for (const [id, node] of after) {
        const old = before.get(id);
        if (!old) board.nodes.create(node as never);
        else if (stable(old) !== stable(node)) {
          const {
            id: _id,
            type: _type,
            typeVersion: _version,
            ...fields
          } = node as never as Node & Record<string, unknown>;
          board.nodes.update(id, fields as never);
        }
      }
      if (Object.keys(patch).length) board.document.patchMetadata(patch as never);
    },
    { origin: "remote", recordHistory: false } as never,
  );
  return true;
}

/** Preserve the viewport and selection when a document requires a full reload. */
export async function applyRemoteDocument(board: PixiBoard, document: BoardDocument) {
  if (applyRemote(board, document)) return;
  const viewport = board.viewport.get();
  const selection = board.selection.get();
  await board.document.load(document);
  board.viewport.set(viewport);
  board.selection.set(selection.filter((id) => board.nodes.get(id)));
}
