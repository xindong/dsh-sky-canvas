import { MotionConfig } from "motion/react";
import { useContext } from "react";
import { useCanvasState } from "../canvases/state.ts";
import { Chips } from "../composer/Chips.tsx";
import { useSettings } from "../settings/store.ts";
import { ChatOutlet } from "./outlet.ts";

export function SelectionDock() {
  const outlet = useContext(ChatOutlet);
  const nodes = useCanvasState((state) => state.nodes);
  const deselect = useCanvasState((state) => state.deselect);
  const motion = useSettings((state) => state.general.motion);
  return outlet && deselect ? (
    <MotionConfig
      reducedMotion={motion === "reduce" ? "always" : motion === "full" ? "never" : "user"}
    >
      <div className="sky:px-[var(--dsh-composer-side-clearance,8px)]">
        <div
          data-sky-selection-dock
          className="sky:mx-auto sky:w-full sky:max-w-[var(--dsh-composer-card-max-width,100%)]"
        >
          <Chips nodes={nodes} onRemoveNode={deselect} />
        </div>
      </div>
    </MotionConfig>
  ) : null;
}
