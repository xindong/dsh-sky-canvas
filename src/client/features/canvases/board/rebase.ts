import type { PixiBoard } from "pixiboardjs";
import type { BoardDocument } from "pixiboardjs/core";
import { applyRemoteDocument, stable } from "./remote.ts";

const same = (a: unknown, b: unknown) => stable(a) === stable(b);
type Metadata = Record<string, unknown>;

/** Pick between three versions of one value; `undefined` when both sides changed it differently. */
function pick<T>(base: T, local: T, remote: T): { value: T } | undefined {
  if (same(base, local) || same(local, remote)) return { value: remote };
  if (same(base, remote)) return { value: local };
  return undefined;
}

type Node = BoardDocument["nodes"][number];
const PLACEMENT = new Set(["x", "y", "rotation", "zIndex", "parentId"]);
/**
 * A generation node changes on the server while the user moves it. Placement follows the user,
 * everything else follows the job.
 */
function mergeGeneration(base?: Node, local?: Node, remote?: Node) {
  if (base?.type !== "processing" && base?.type !== "llm") return undefined;
  // Deleting a running node wins over its status updates.
  if (!local || !remote) return { value: local ? remote : undefined };
  const [b, l, r] = [base, local, remote] as unknown as Metadata[];
  const value: Metadata = {};
  for (const key of new Set([...Object.keys(l), ...Object.keys(r)])) {
    const chosen = pick(b[key], l[key], r[key]) ?? {
      value: PLACEMENT.has(key) ? l[key] : r[key],
    };
    if (chosen.value !== undefined) value[key] = chosen.value;
  }
  if (remote.type === base.type && local.type === base.type) {
    const props = { ...(r.props as Metadata) };
    for (const key of ["draft", "prompt", "outputFormat", "model"]) {
      const get = (n: Metadata) => (n.props as Metadata)?.[key];
      const selected = pick(get(b), get(l), get(r));
      if (!selected) return undefined;
      if (selected.value === undefined) delete props[key];
      else props[key] = selected.value;
    }
    value.props = props;
  }
  return { value: value as unknown as Node };
}

/**
 * Three-way merge by node: `base` is what this page last synced, `local` its unsaved board,
 * `remote` what the server holds now. A node only one side touched keeps that side's version;
 * `undefined` means some node (or asset list, or metadata key) was changed differently by both.
 */
export function mergeDocuments(
  base: BoardDocument,
  local: BoardDocument,
  remote: BoardDocument,
): BoardDocument | undefined {
  const index = (document: BoardDocument) => new Map(document.nodes.map((n) => [n.id, n]));
  const [b, l, r] = [index(base), index(local), index(remote)];
  const nodes = new Map(r);
  for (const id of new Set([...b.keys(), ...l.keys()])) {
    const chosen =
      pick(b.get(id), l.get(id), r.get(id)) ?? mergeGeneration(b.get(id), l.get(id), r.get(id));
    if (!chosen) return undefined;
    if (chosen.value) nodes.set(id, chosen.value);
    else nodes.delete(id);
  }
  const assets = pick(base.assets ?? [], local.assets ?? [], remote.assets ?? []);
  if (!assets) return undefined;
  const meta = (document: BoardDocument) => (document.metadata ?? {}) as Metadata;
  const metadata: Metadata = { ...meta(remote) };
  for (const key of new Set([...Object.keys(meta(base)), ...Object.keys(meta(local))])) {
    const chosen = pick(meta(base)[key], meta(local)[key], meta(remote)[key]);
    if (!chosen) return undefined;
    if (chosen.value === undefined) delete metadata[key];
    else metadata[key] = chosen.value;
  }
  return { ...remote, nodes: [...nodes.values()], assets: assets.value, metadata } as BoardDocument;
}

/**
 * On a 409 the server sends its current document. Bring the board to base-plus-both-sides'
 * changes and return that document: the caller saves against its revision. `undefined` when the
 * sides really conflict (the board is left untouched).
 */
export async function rebase(
  board: PixiBoard,
  base: BoardDocument,
  conflict: Response,
): Promise<BoardDocument | undefined> {
  const remote = (await conflict.json().catch(() => ({}))).document as BoardDocument | undefined;
  const merged = remote && mergeDocuments(base, board.document.toJSON(), remote);
  if (!remote || !merged) return undefined;
  await applyRemoteDocument(board, merged);
  return remote;
}

export function retainUnsavedBoard(
  board: PixiBoard,
  canvasId: string,
  hasUnsavedChanges: () => boolean,
) {
  const recover = () =>
    sessionStorage.setItem(
      `sky-canvas:recovery:${canvasId}`,
      JSON.stringify(board.document.toJSON()),
    );
  const beforeUnload = (event: BeforeUnloadEvent) => {
    if (!hasUnsavedChanges()) return;
    recover();
    event.preventDefault();
  };
  window.addEventListener("beforeunload", beforeUnload);
  return { recover, dispose: () => window.removeEventListener("beforeunload", beforeUnload) };
}
