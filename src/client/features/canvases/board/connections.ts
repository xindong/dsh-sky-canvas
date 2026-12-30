import type { PixiBoard } from "pixiboardjs";
import { attachConnections, type ConnectionDropInfo } from "pixiboardjs/browser";
import { canLink } from "../../../../shared/board/flow-links.ts";
import type { createDisposalScope } from "./disposal.ts";
import { createEmitter } from "./emitter.ts";
import { textTheme } from "./theme.ts";
import { forwardWheel } from "./wheel.ts";
export async function attachBoardConnections(
  board: PixiBoard,
  host: HTMLElement,
  overlay: HTMLElement,
  scope: ReturnType<typeof createDisposalScope>,
) {
  const linkDrops = createEmitter<ConnectionDropInfo>();
  const connections = await attachConnections(board, {
    surface: host,
    overlay,
    enabled: true,
    persistSettings: false,
    exitDuration: 160,
    animation: { reveal: 0, retract: 0 },
    canStartConnection: (id) => board.nodes.get(id)?.type !== "frame",
    canConnect: (source, target) => canLink(board.nodes.get(source), board.nodes.get(target)),
    defaultKind: (source) => (board.nodes.get(source)?.parentId ? "data" : undefined),
    onDropOnEmpty: linkDrops.emit,
  });
  scope.defer(() => connections.destroy());
  const wheelToCanvas = forwardWheel(host);
  const wheelAtPort = (event: WheelEvent) => {
    if (event.target instanceof Element && event.target.closest(".pixiboard-connection-port"))
      wheelToCanvas(event);
  };
  overlay.addEventListener("wheel", wheelAtPort, { passive: false });
  scope.defer(() => overlay.removeEventListener("wheel", wheelAtPort));
  board.text.setTheme(textTheme(host));
  const themeObserver = new MutationObserver(() => board.text.setTheme(textTheme(host)));
  for (const target of [document.body, document.documentElement])
    themeObserver.observe(target, { attributes: true });
  scope.defer(() => themeObserver.disconnect());
  return { connections, linkDrops, wheelToCanvas };
}
