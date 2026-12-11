import type { PixiBoard } from "pixiboardjs";
import type { BoardDocument } from "pixiboardjs/core";
import { translate } from "../../../i18n/index.ts";
import type { PreviewService } from "../../previews/cards/types.ts";
import { holdOperation } from "../feedback.ts";
import { revealNodes } from "./reflow.ts";
import { isMediaNode, mediaPatch, previewInfo } from "./settle.ts";

export type PrepareRemote = (document: BoardDocument) =>
  | {
      ready: Promise<BoardDocument>;
      reveal: () => void;
      release: () => void;
    }
  | undefined;

/** Stage new Agent media before applying it, retaining the positions authored by the Agent. */
export function prepareRemoteMedia(
  board: PixiBoard,
  service: Pick<PreviewService, "acquireTexture" | "knownInfo">,
  host: HTMLElement,
  materialize: (ids: string[]) => void,
): PrepareRemote {
  return (document) => {
    const newMedia = document.nodes.filter(
      (node) => !board.nodes.get(node.id) && isMediaNode(node),
    );
    if (!newMedia.length) return;
    const release = holdOperation(
      crypto.randomUUID(),
      translate("import.agentTitleCount", { count: newMedia.length }),
      translate("import.settling"),
    );
    const ids = newMedia.map((node) => node.id);
    const ready = Promise.all(
      newMedia.map(async (node) => {
        const patch = mediaPatch(node, await previewInfo(node, service));
        return [node.id, Object.keys(patch).length ? { ...node, ...patch } : node] as const;
      }),
    ).then((settled) => {
      if (settled.every(([, node], index) => node === newMedia[index])) return document;
      const byId = new Map(settled);
      return { ...document, nodes: document.nodes.map((node) => byId.get(node.id) ?? node) };
    });
    return {
      ready,
      reveal: () => {
        revealNodes(board, ids, host);
        materialize(ids);
      },
      release,
    };
  };
}
