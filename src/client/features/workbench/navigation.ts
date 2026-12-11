import type { ILayout, MainPanelId } from "@deepseek-ai/dsh-client-ui-layout/client";

export const WORKBENCH_PANEL = "dsh-sky-canvas" as MainPanelId;
export const WORKBENCH_EXIT = "dsh-sky-canvas-exit" as MainPanelId;

const OPEN_KEY = "sky-canvas:workbench-open";

function browserStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** Keep the workspace on screen when native Session navigation reveals Conversation.
 * Use public panel actions only; leave Session selection and pending navigation intact.
 * Other tools temporarily cover the workbench; only the exit action ends the mode.
 */
export function installWorkbenchMode(
  layout: Pick<ILayout, "panelInfo" | "selectPanel">,
  available: () => boolean = () => true,
  onChange: (active: boolean) => void = () => {},
  storage: Pick<Storage, "getItem" | "setItem"> | undefined = browserStorage(),
) {
  let active = layout.panelInfo.getSnapshot().activePanelId === WORKBENCH_PANEL;
  let restoring = false;
  const update = (next: boolean) => {
    if (active === next) return;
    active = next;
    try {
      storage?.setItem(OPEN_KEY, active ? "1" : "0");
    } catch {
      // The workbench remains usable when the browser blocks storage.
    }
    onChange(active);
  };
  onChange(active);
  const stop = layout.panelInfo.subscribe(() => {
    if (restoring) return;
    const panel = layout.panelInfo.getSnapshot().activePanelId;
    if (panel === WORKBENCH_EXIT) {
      update(false);
      layout.selectPanel(null);
      return;
    }
    if (panel === WORKBENCH_PANEL) {
      update(true);
      return;
    }
    if (panel !== null) return;
    if (!active) return;
    if (!available()) {
      update(false);
      return;
    }
    restoring = true;
    try {
      layout.selectPanel(WORKBENCH_PANEL);
    } finally {
      restoring = false;
    }
  });
  let reopen = false;
  try {
    reopen = storage?.getItem(OPEN_KEY) === "1";
  } catch {
    // Leave native navigation in place when storage is unavailable.
  }
  if (reopen && layout.panelInfo.getSnapshot().activePanelId === null && available())
    layout.selectPanel(WORKBENCH_PANEL);
  return stop;
}
