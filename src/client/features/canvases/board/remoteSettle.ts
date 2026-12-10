import type { PixiBoard } from "pixiboardjs";
import { translate } from "../../../i18n/index.ts";
import type { PreviewService } from "../../previews/cards/types.ts";
import { holdOperation } from "../feedback.ts";
import { revealNodes } from "./reflow.ts";
import { isMediaNode, settleNodes } from "./settle.ts";

/**
 * Agent writes that bring new media nodes (Cindy's `settleRemoteNodes`): the canvas is locked
 * until their previews are ready and their shapes are right, then they are revealed, so the
 * batch does not jump around after it appears.
 */
export function watchRemoteNodes(board: PixiBoard, service: PreviewService, host: HTMLElement) {
  let known = new Set(board.nodes.list().map((node) => node.id));
  return board.on("change", (event) => {
    const ids = board.nodes.list().map((node) => node.id);
    const added = ids.filter((id) => !known.has(id));
    known = new Set(ids);
    // Another writer's nodes arrive as a "remote" change, or as a full "load" when asset records
    // changed too (any new media does that). Local edits use other origins.
    if (event.changeSet.origin !== "remote" && event.changeSet.origin !== "load") return;
    const media = added.filter((id) => isMediaNode(board, id));
    if (!media.length) return;
    const release = holdOperation(
      "agent-settle",
      translate("import.agentTitleCount", { count: media.length }),
      translate("import.settling"),
    );
    void settleNodes(board, service, media)
      .then(() => revealNodes(board, media, host))
      .finally(release);
  });
}
